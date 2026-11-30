import {
  NO_KNOWLEDGE_DIRECTIVE,
  buildKnowledgeContext,
  composeSystemPrompt,
  generateAgentReply,
  outOfHoursRule,
} from "@replyra/ai"
import { db, schema } from "@replyra/db"
import {
  QUEUE,
  type WhatsappOutboundPayload,
  type WorkflowExecutePayload,
  getQueue,
  whatsappInboundPayload,
} from "@replyra/queues"
import type { Job } from "bullmq"
import { and, eq } from "drizzle-orm"
import { syncLeadIfNew } from "../services/crm-sync"
import { alertOwner, alertOwnerAboutOrder } from "../services/owner-alerts"
import { getWorkspaceModel, isWithinQuota } from "../services/quota"
import {
  loadHistory,
  loadWhatsappConversation,
  saveWhatsappMessage,
} from "../services/whatsapp-conversation"
import { getEnabledWorkflow } from "../services/workflows"
import { isOwnerBanned } from "../services/workspace-ban"

/** Inbound WhatsApp message → agent reply → persist → enqueue outbound.
 *  Mirrors the telegram/instagram inbound workers; only the channel + id
 *  fields differ. */
export async function processWhatsappInbound(job: Job): Promise<{ ok: true }> {
  const d = whatsappInboundPayload.parse(job.data)
  // Dedupe-ключи per-job: stall-retry не создаёт вторые строки/списания.
  const jobKey = `wa-in:${job.id}`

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
    const paused = await loadWhatsappConversation(
      d.workspaceId,
      d.agentId,
      d.fromPhone,
      d.contactName,
    )
    await saveWhatsappMessage(paused.id, "user", d.text, { dedupeKey: `${jobKey}:user` })
    console.warn(
      `[queue] агент на паузе — автоответ не отправлен. workspace=${d.workspaceId} agent=${d.agentId} channel=whatsapp`,
    )
    return { ok: true }
  }

  const conv = await loadWhatsappConversation(d.workspaceId, d.agentId, d.fromPhone, d.contactName)

  // A workflow handoff node parked this conversation with a human. Keep the
  // transcript and CRM flowing, but send no auto-reply.
  if (conv.status === "handoff") {
    // Повтор, а владелец успел снова перехватить диалог — молчим.
    if (d.replay) return { ok: true }
    await saveWhatsappMessage(conv.id, "user", d.text, { dedupeKey: `${jobKey}:user` })
    await syncLeadIfNew(conv, d.text)
    return { ok: true }
  }

  // Повтор из кабинета отвечает на сообщение, которое уже в транскрипте.
  if (!d.replay) {
    await saveWhatsappMessage(conv.id, "user", d.text, { dedupeKey: `${jobKey}:user` })
    // Best-effort CRM sync (idempotent — fires only on first message).
    await syncLeadIfNew(conv, d.text)
  }

  // Бан владельца — раньше квоты. У квоты есть свой ответ покупателю («лимит
  // исчерпан, ответит менеджер»), а забаненный воркспейс обязан молчать:
  // решение владельца платформы не выносится наружу. Сообщение уже сохранено,
  // пропускаем только ответ.
  if (await isOwnerBanned(d.workspaceId)) {
    console.warn(
      `[queue] владелец забанен — ответа нет. workspace=${d.workspaceId} channel=whatsapp`,
    )
    return { ok: true }
  }

  // Quota gate: stop before the costly AI call if the workspace is over its
  // monthly allowance. The user message is already persisted — only the
  // auto-reply is skipped.
  if (!(await isWithinQuota(d.workspaceId))) return { ok: true }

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
      target: { channel: "whatsapp", accountId: d.accountId, toPhone: d.fromPhone },
      text: d.text,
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
    ? await buildKnowledgeContext({ workspaceId: d.workspaceId, query: d.text }).catch((e) => {
        console.warn(`[queue] база знаний недоступна, отвечаем без неё: ${(e as Error).message}`)
        return NO_KNOWLEDGE_DIRECTIVE
      })
    : NO_KNOWLEDGE_DIRECTIVE
  const reply = await generateAgentReply(
    {
      model: await getWorkspaceModel(d.workspaceId),
      systemPrompt: composeSystemPrompt({
        ownPrompt: agent.systemPrompt,
        name: agent.name,
        language: agent.language,
        customerMessage: d.text,
        // Магазин закрыт — агент признаёт это, но всё равно отвечает.
        extraRules: outOfHoursRule(agent.hoursJson) ?? undefined,
      }),
      temperature: agent.temperature / 100,
      workspaceId: d.workspaceId,
      agentId: d.agentId,
      ragEnabled: Boolean(kb),
      knowledgeContext,
      // Передача человеку (requestHuman) и пробелы базы знаний.
      conversationId: conv.id,
      channel: "whatsapp",
      question: d.text,
    },
    history,
  )

  // Deliver exactly what was persisted: on a stall/retry the reply is
  // regenerated (temperature>0), but `saved.text` is the FIRST one — mirror of
  // the telegram worker's canonical-text discipline.
  const saved = await saveWhatsappMessage(conv.id, "assistant", reply.text, {
    tokensIn: reply.usage.inputTokens,
    tokensOut: reply.usage.outputTokens,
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

  const out: WhatsappOutboundPayload = {
    accountId: d.accountId,
    toPhone: d.fromPhone,
    conversationId: conv.id,
    text: saved.text,
  }
  // Deterministic jobId so a retried inbound job can't enqueue duplicate sends.
  await getQueue(QUEUE.whatsappOutbound).add("outbound", out, {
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
      contactName: d.contactName,
      text: d.text,
    })
  }
  return { ok: true }
}
