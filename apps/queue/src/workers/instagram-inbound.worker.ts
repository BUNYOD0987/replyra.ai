import {
  NO_KNOWLEDGE_DIRECTIVE,
  buildKnowledgeContext,
  composeSystemPrompt,
  generateAgentReply,
  outOfHoursRule,
} from "@replyra/ai"
import { db, schema } from "@replyra/db"
import {
  type InstagramOutboundPayload,
  QUEUE,
  type WorkflowExecutePayload,
  getQueue,
  instagramInboundPayload,
} from "@replyra/queues"
import type { Job } from "bullmq"
import { and, eq } from "drizzle-orm"
import { syncLeadIfNew } from "../services/crm-sync"
import { resolveLang } from "../services/greeting"
import {
  loadHistory,
  loadInstagramConversation,
  saveInstagramMessage,
} from "../services/instagram-conversation"
import { instagramMediaToText } from "../services/instagram-media"
import { fillInstagramContact } from "../services/instagram-profile"
import {
  IG_MARK,
  MEDIA_REPLY_RULE,
  type MediaFailure,
  lastCustomerLanguage,
  mediaFailureReply,
} from "../services/media-replies"
import { alertOwner, alertOwnerAboutOrder } from "../services/owner-alerts"
import { getWorkspaceModel, isWithinQuota } from "../services/quota"
import { getEnabledWorkflow } from "../services/workflows"
import { isOwnerBanned } from "../services/workspace-ban"

/** Inbound Instagram DM → agent reply → persist → enqueue outbound.
 *  Mirrors telegram-inbound.worker.ts; only the channel + id fields differ. */
export async function processInstagramInbound(job: Job): Promise<{ ok: true }> {
  const d = instagramInboundPayload.parse(job.data)
  // Dedupe-ключи per-job: stall-retry не создаёт вторые строки/списания.
  const jobKey = `ig-in:${job.id}`

  const [agent] = await db
    .select()
    .from(schema.agents)
    .where(and(eq(schema.agents.id, d.agentId), eq(schema.agents.workspaceId, d.workspaceId)))
    .limit(1)
  if (!agent) return { ok: true } // agent removed — drop the message

  // «Приостановить» в кабинете должно означать «замолчал», а не только
  // сменить цвет бейджа: статус писался в БД и не читался ни одним каналом —
  // остановленный агент продолжал отвечать клиентам и списывать квоту.
  // Сообщение всё равно сохраняем в транскрипт: владелец должен видеть, что
  // ему писали, пока агент стоял на паузе.
  if (agent.status === "paused") {
    // Повтор из кабинета: сообщение уже в транскрипте, ответа на паузе нет.
    if (d.replay) return { ok: true }
    const paused = await fillInstagramContact(
      await loadInstagramConversation(d.workspaceId, d.agentId, d.senderId, d.senderName),
      d.accountId,
      d.senderId,
    )
    // Вложение на паузе модели не отдаём — в переписку уходит его метка.
    const label = d.attachment ? `[${d.attachment.kind}]` : d.storyReply ? IG_MARK.storyReply : ""
    const stored = [label, d.text.trim()].filter(Boolean).join(" ")
    await saveInstagramMessage(paused.id, "user", stored, { dedupeKey: `${jobKey}:user` })
    console.warn(
      `[queue] агент на паузе — автоответ не отправлен. workspace=${d.workspaceId} agent=${d.agentId} channel=instagram`,
    )
    return { ok: true }
  }

  // Вложение или ответ на историю → текст, до всех веток ниже: перехват
  // оператором, CRM, база знаний и язык ответа работают с текстом (как в
  // Telegram). Сначала бан и квота — забаненному или исчерпавшему лимит
  // воркспейсу модель не зовём: вложение уходит дальше меткой «[voice]».
  let text = d.text
  let ragQuery: string | null = null
  let languageHint: string | null = null
  let mediaUsage = { inputTokens: 0, outputTokens: 0 }
  let mediaFailure: MediaFailure | null = null
  if (d.attachment || d.storyReply) {
    const label = d.attachment ? `[${d.attachment.kind}]` : IG_MARK.storyReply
    if ((await isOwnerBanned(d.workspaceId)) || !(await isWithinQuota(d.workspaceId))) {
      text = d.text ? `${label} ${d.text}` : label
    } else {
      const res = await instagramMediaToText(d, agent.language)
      if (res.ok) {
        text = res.stored
        ragQuery = res.query
        languageHint = res.languageHint
        mediaUsage = res.usage
      } else if (!d.text.trim()) {
        // Вложение не прочиталось и слов нет — ответим причиной, а не тишиной.
        // Если слова есть, отвечаем на них, как до появления вложений.
        text = label
        mediaFailure = res.reason
      }
    }
  }

  // Комментарий под постом — отвечаем под ним же, а не в директ: человек мог
  // никогда не писать в директ и ответа там просто не увидит.
  const replyTo = d.commentId ? { commentId: d.commentId } : {}

  const conv = await fillInstagramContact(
    await loadInstagramConversation(d.workspaceId, d.agentId, d.senderId, d.senderName),
    d.accountId,
    d.senderId,
  )

  // A workflow handoff node parked this conversation with a human. Keep the
  // transcript and CRM flowing, but send no auto-reply.
  if (conv.status === "handoff") {
    // Повтор, а владелец успел снова перехватить диалог — молчим.
    if (d.replay) return { ok: true }
    await saveInstagramMessage(conv.id, "user", text, { dedupeKey: `${jobKey}:user` })
    await syncLeadIfNew(conv, text)
    // Расшифровку для оператора делала платная модель, а ответа, который
    // списал бы сообщение, не будет — списываем её саму (как в Telegram).
    // Метки стикера, рилса и истории модель не зовут — они бесплатны.
    if (mediaUsage.inputTokens + mediaUsage.outputTokens > 0) {
      await db
        .insert(schema.usageEvents)
        .values({
          workspaceId: d.workspaceId,
          kind: "message",
          qty: 1,
          dedupeKey: `${jobKey}:media`,
        })
        .onConflictDoNothing({ target: schema.usageEvents.dedupeKey })
    }
    return { ok: true }
  }

  // Повтор из кабинета отвечает на сообщение, которое уже в транскрипте.
  if (!d.replay) {
    await saveInstagramMessage(conv.id, "user", text, { dedupeKey: `${jobKey}:user` })
    // Best-effort CRM sync (idempotent — fires only on first message).
    await syncLeadIfNew(conv, text)
  }

  // Бан владельца — раньше квоты. У квоты есть свой ответ покупателю («лимит
  // исчерпан, ответит менеджер»), а забаненный воркспейс обязан молчать:
  // решение владельца платформы не выносится наружу. Сообщение уже сохранено,
  // пропускаем только ответ.
  if (await isOwnerBanned(d.workspaceId)) {
    console.warn(
      `[queue] владелец забанен — ответа нет. workspace=${d.workspaceId} channel=instagram`,
    )
    return { ok: true }
  }

  // Quota gate: stop before the costly AI call if the workspace is over its
  // monthly allowance. The user message is already persisted — only the
  // auto-reply is skipped.
  if (!(await isWithinQuota(d.workspaceId))) return { ok: true }

  // Вложение не прочиталось: причина на языке прошлых сообщений клиента, а
  // если их нет — на языке агента (профиль Instagram языка не сообщает). Без
  // модели — квота не списывается.
  if (mediaFailure) {
    const lang =
      lastCustomerLanguage(await loadHistory(conv.id)) ?? resolveLang(undefined, agent.language)
    const fallbackText = mediaFailureReply(mediaFailure, lang)
    const saved = await saveInstagramMessage(conv.id, "assistant", fallbackText, {
      dedupeKey: `${jobKey}:assistant`,
    })
    const out: InstagramOutboundPayload = {
      accountId: d.accountId,
      recipientId: d.senderId,
      ...replyTo,
      conversationId: conv.id,
      text: saved.text,
    }
    await getQueue(QUEUE.instagramOutbound).add("outbound", out, { jobId: `in-${job.id}` })
    return { ok: true }
  }

  // Workflow path: an enabled workflow intercepts the message and owns reply
  // generation from here. Deterministic jobId — a retried inbound job can't
  // start a second run.
  const wf = await getEnabledWorkflow(d.workspaceId, d.agentId)
  if (wf) {
    const run: WorkflowExecutePayload = {
      workflowId: wf.id,
      workspaceId: d.workspaceId,
      agentId: d.agentId,
      conversationId: conv.id,
      target: { channel: "instagram", accountId: d.accountId, recipientId: d.senderId, ...replyTo },
      text,
      vars: {},
      stepBase: 0,
    }
    await getQueue(QUEUE.workflow).add("execute", run, { jobId: `wf-${job.id}` })
    return { ok: true }
  }

  // Enable the knowledge tool only if the workspace has a ready source.
  const [kb] = await db
    .select({ id: schema.knowledgeSources.id })
    .from(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.workspaceId, d.workspaceId),
        eq(schema.knowledgeSources.status, "ready"),
      ),
    )
    .limit(1)

  const history = await loadHistory(conv.id)
  // Выжимка из базы знаний ищется здесь, а не оставляется на усмотрение
  // модели: gemini-3.1-flash-lite (free/start) не зовёт searchKnowledge и
  // отвечает общими словами при том, что ответ есть в документе.
  // Сбой поиска по базе знаний не должен стоить клиенту ответа. Внутри —
  // обращение к эмбеддинг-модели через шлюз: любой 429, 5xx или таймаут
  // валил задачу целиком, и сообщение оставалось без ответа вообще.
  // Правильная деградация — ответить без базы знаний, а не промолчать.
  const knowledgeContext = kb
    ? await buildKnowledgeContext({ workspaceId: d.workspaceId, query: ragQuery ?? text }).catch(
        (e) => {
          console.warn(`[queue] база знаний недоступна, отвечаем без неё: ${(e as Error).message}`)
          return NO_KNOWLEDGE_DIRECTIVE
        },
      )
    : NO_KNOWLEDGE_DIRECTIVE
  const reply = await generateAgentReply(
    {
      model: await getWorkspaceModel(d.workspaceId),
      systemPrompt: composeSystemPrompt({
        ownPrompt: agent.systemPrompt,
        name: agent.name,
        language: agent.language,
        // Метка вроде «[sticker]» — не слова человека: язык по ней не определяем.
        customerMessage: languageHint ?? text,
        extraRules:
          [languageHint !== null ? MEDIA_REPLY_RULE : "", outOfHoursRule(agent.hoursJson) ?? ""]
            .filter(Boolean)
            .join(" ") || undefined,
        // Слов нет вовсе (стикер, рилс, фото или видео без подписи) — язык из
        // прошлых сообщений клиента, а если их нет — язык агента.
        replyLanguage:
          languageHint === ""
            ? (lastCustomerLanguage(history) ?? resolveLang(undefined, agent.language))
            : undefined,
      }),
      temperature: agent.temperature / 100,
      workspaceId: d.workspaceId,
      agentId: d.agentId,
      ragEnabled: Boolean(kb),
      knowledgeContext,
      // Передача человеку (requestHuman) и пробелы базы знаний.
      conversationId: conv.id,
      channel: "instagram",
      question: ragQuery ?? text,
    },
    history,
  )

  // Deliver exactly what was persisted: on a stall/retry the reply is
  // regenerated (temperature>0), but `saved.text` is the FIRST one — mirror of
  // the telegram worker's canonical-text discipline.
  const saved = await saveInstagramMessage(conv.id, "assistant", reply.text, {
    // Расшифровка голосового или описание фото — часть стоимости этого ответа.
    tokensIn: reply.usage.inputTokens + mediaUsage.inputTokens,
    tokensOut: reply.usage.outputTokens + mediaUsage.outputTokens,
    dedupeKey: `${jobKey}:assistant`,
  })
  await db
    .insert(schema.usageEvents)
    .values({
      workspaceId: d.workspaceId,
      kind: "message",
      // Quota meters by AI reply (1 per message), matching the plan copy
      // ("xabar/oy"). Token totals are kept in messages.tokensIn/tokensOut
      // for cost analytics and are NOT counted against the quota.
      qty: 1,
      dedupeKey: jobKey,
    })
    .onConflictDoNothing({ target: schema.usageEvents.dedupeKey })

  const out: InstagramOutboundPayload = {
    accountId: d.accountId,
    recipientId: d.senderId,
    ...replyTo,
    conversationId: conv.id,
    text: saved.text,
  }
  // Deterministic jobId so a retried inbound job can't enqueue duplicate sends.
  await getQueue(QUEUE.instagramOutbound).add("outbound", out, {
    jobId: `in-${job.id}`,
  })
  // Агент сохранил заказ — владельцу уходит карточка: кто, что и куда везти.
  if (reply.orderId) {
    await alertOwnerAboutOrder({
      workspaceId: d.workspaceId,
      orderId: reply.orderId,
      conversationId: conv.id,
    })
  }
  // Агент передал диалог человеку по просьбе клиента — владелец узнаёт сразу.
  if (reply.handedOff) {
    await alertOwner({
      kind: "handoff",
      workspaceId: d.workspaceId,
      conversationId: conv.id,
      contactName: conv.contactName ?? d.senderName,
      text,
    })
  }
  return { ok: true }
}
