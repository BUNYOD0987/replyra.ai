import {
  NO_KNOWLEDGE_DIRECTIVE,
  OPERATOR_WILL_REPLY,
  PERSONAL_ACCOUNT_RULE,
  QR_COMPLAINT_RULE,
  buildKnowledgeContext,
  composeSystemPrompt,
  generateAgentReply,
  isNoReply,
  outOfHoursRule,
} from "@replyra/ai"
import { db, schema } from "@replyra/db"
import {
  QUEUE,
  type TelegramInboundPayload,
  type TelegramOutboundPayload,
  type WorkflowExecutePayload,
  checkNotifyStartPayload,
  getQueue,
  notifyLinkSecret,
  telegramInboundPayload,
} from "@replyra/queues"
import type { Job } from "bullmq"
import { and, eq } from "drizzle-orm"
import { syncLeadIfNew } from "../services/crm-sync"
import { isStartCommand, resolveLang, startGreeting } from "../services/greeting"
import { CONTACT_BUTTON, contactCard, contactThanks } from "../services/lead-contact"
import { leadCard, shouldNotifyOwner } from "../services/lead-notify"
import { MEDIA_REPLY_RULE, type MediaFailure, mediaFailureReply } from "../services/media-replies"
import {
  alertOwner,
  alertOwnerAboutOrder,
  cabinetLink,
  notifyLinkReply,
} from "../services/owner-alerts"
import { isQrStart, qrGreeting } from "../services/qr-placard"
import { getWorkspaceModel, isWithinQuota } from "../services/quota"
import { takeReplySlot } from "../services/reply-cap"
import { handleSalesLink, isSalesBot, parseSalesLink, startPayload } from "../services/sales-link"
import {
  ALBUM_JOB,
  ALBUM_WAIT_MS,
  albumJobId,
  albumToText,
  mergeAlbum,
  stashAlbumPart,
  takeAlbum,
} from "../services/telegram-album"
import {
  BURST_JOB,
  burstJobId,
  mergeBurst,
  stashBurstMessage,
  takeBurst,
} from "../services/telegram-burst"
import { telegramCarrierOf } from "../services/telegram-carrier"
import {
  loadHistory,
  loadTelegramConversation,
  saveTelegramMessage,
} from "../services/telegram-conversation"
import { isChatHeld } from "../services/telegram-hold"
import { mediaToText } from "../services/telegram-media"
import { keepTyping, sendTyping } from "../services/telegram-typing"
import { getEnabledWorkflow } from "../services/workflows"
import { isOwnerBanned } from "../services/workspace-ban"

/** Отправляется покупателю, когда у владельца кончились сообщения по тарифу.
 *  Молчание для покупателя выглядит как «магазин меня игнорирует» — он не
 *  знает и не должен знать про чужие лимиты. Обещаем человека, а не тишину. */
const QUOTA_REPLY = OPERATOR_WILL_REPLY

/**
 * Стоит ли подождать, не допишет ли человек ещё.
 *
 * Ждём только обычный текст, на который ответит ИИ. Всё остальное идёт сразу:
 * у команды (/start, ссылки бота) мгновенный готовый ответ; голосовое, фото и
 * альбом — законченные сообщения со своим путём; повтор из кабинета уже
 * собран; а когда агент на паузе или чат ведёт сам владелец, отвечать некому
 * и сообщение нужно просто сохранить.
 */
function waitsForMore(
  d: TelegramInboundPayload,
  agent: { replyDelaySec?: number | null; status?: string | null },
  jobName: string | undefined,
): agent is { replyDelaySec: number; status?: string | null } {
  if (!agent.replyDelaySec || agent.replyDelaySec <= 0) return false
  if (agent.status === "paused") return false
  if (jobName === ALBUM_JOB || d.mediaGroupId) return false
  if (d.kind !== "text" || d.replay || d.holdActive) return false
  const text = d.text.trim()
  return text.length > 0 && !text.startsWith("/")
}

/** Inbound Telegram message → agent reply → persist → enqueue outbound. */
export async function processTelegramInbound(job: Job): Promise<{ ok: true }> {
  let d = telegramInboundPayload.parse(job.data)
  // Job-scoped dedupe keys make every write idempotent under BullMQ retries.
  const jobKey = `tg-in:${job.id}`
  // Which carrier answers — a @BotFather bot or the owner's personal account.
  // Validated as exactly-one upstream, so it is copied verbatim into every
  // reply this job produces. Бизнес-чат — тот же бот, но ответ уходит от
  // имени владельца, поэтому id подключения едет вместе с ним.
  const carrier = {
    botId: d.botId,
    accountId: d.accountId,
    ...(d.businessConnectionId ? { businessConnectionId: d.businessConnectionId } : {}),
  }
  const convCarrier = telegramCarrierOf(d)

  // Часть альбома откладываем и ставим одну задачу на весь альбом (см.
  // services/telegram-album). Задача альбома забирает все части и дальше идёт
  // обычным путём как одно сообщение. Часть, опоздавшая к уже забранному
  // альбому, обрабатывается отдельно — не пропадает.
  let album: TelegramInboundPayload[] | null = null
  if (d.mediaGroupId) {
    if (job.name === ALBUM_JOB) {
      const parts = await takeAlbum(d)
      album = parts.length > 0 ? parts : [d]
      d = mergeAlbum(album)
    } else if (await stashAlbumPart(d)) {
      await getQueue(QUEUE.telegramInbound).add(ALBUM_JOB, d, {
        jobId: albumJobId(d),
        delay: ALBUM_WAIT_MS,
      })
      return { ok: true }
    }
  }

  // Владелец нажал Start по ссылке «Получать уведомления» из кабинета. Это
  // служебная команда, а не вопрос покупателя: без ИИ и без транскрипта, и
  // до проверок агента — привязать уведомления можно и при агенте на паузе.
  const startArg =
    d.kind !== "unsupported" && d.botId && !d.businessConnectionId ? startPayload(d.text) : null
  if (d.botId && startArg?.startsWith("notify_")) {
    const secret = notifyLinkSecret()
    const ok =
      Boolean(secret) && checkNotifyStartPayload(startArg, d.botId, secret as string) === "ok"
    if (ok) {
      await db
        .update(schema.telegramBots)
        .set({ notifyChatId: d.chatId })
        .where(eq(schema.telegramBots.id, d.botId))
    }
    const ownerConv = await loadTelegramConversation(
      d.workspaceId,
      d.agentId,
      d.chatId,
      d.contactName,
      "bot",
    )
    const reply: TelegramOutboundPayload = {
      ...carrier,
      chatId: d.chatId,
      conversationId: ownerConv.id,
      text: notifyLinkReply(ok, d.languageCode),
    }
    await getQueue(QUEUE.telegramOutbound).add("notify-link", reply, { jobId: `in-${job.id}` })
    return { ok: true }
  }

  const [agent] = await db
    .select()
    .from(schema.agents)
    .where(and(eq(schema.agents.id, d.agentId), eq(schema.agents.workspaceId, d.workspaceId)))
    .limit(1)
  if (!agent) {
    // Same class of silence: the bot is still connected but its agent is gone,
    // so every customer message vanishes. Say so.
    console.warn(
      `[queue] agent missing — message dropped. workspace=${d.workspaceId} agent=${d.agentId} channel=telegram`,
    )
    return { ok: true }
  }

  // Серия сообщений (services/telegram-burst): человек пишет частями, агент
  // ждёт паузу и отвечает на всё разом. Отложенная задача либо забирает серию
  // и дальше идёт обычным путём как одно сообщение, либо уходит ни с чем —
  // человек дописал ещё, и ответит задача его последнего сообщения.
  if (job.name === BURST_JOB) {
    const parts = await takeBurst(d, d.burstToken ?? "")
    if (!parts) return { ok: true }
    d = mergeBurst(parts)
    // Пауза — это окно, в которое владелец успевает ответить клиенту руками.
    // Признак перехвата считался, когда сообщение пришло; перепроверяем его
    // сейчас, иначе на один вопрос уйдут два ответа — человека и агента.
    if (await isChatHeld(d)) d = { ...d, holdActive: true }
  } else if (waitsForMore(d, agent, job.name)) {
    const token = String(job.id)
    const { delayMs } = await stashBurstMessage(d, token, agent.replyDelaySec * 1000)
    // Пауза серии — несколько секунд тишины в чате. «Печатает…» говорит
    // клиенту, что его услышали. Не на паузе агента и не при перехвате.
    if (agent.status !== "paused" && !d.holdActive) sendTyping(d)
    await getQueue(QUEUE.telegramInbound).add(
      BURST_JOB,
      { ...d, burstToken: token },
      { jobId: burstJobId(d, token), delay: delayMs },
    )
    return { ok: true }
  }

  // «Приостановить» в кабинете должно означать «замолчал», а не только
  // сменить цвет бейджа: статус писался в БД и не читался ни одним каналом —
  // остановленный агент продолжал отвечать клиентам и списывать квоту.
  // Сообщение всё равно сохраняем в транскрипт: владелец должен видеть, что
  // ему писали, пока агент стоял на паузе.
  if (agent.status === "paused") {
    // Повтор из кабинета: сообщение уже в транскрипте, ответа на паузе нет.
    if (d.replay) return { ok: true }
    await loadTelegramConversation(d.workspaceId, d.agentId, d.chatId, d.contactName, convCarrier)
      .then((c) =>
        saveTelegramMessage(
          c.id,
          "user",
          d.kind === "text" ? d.text : `[${d.mediaKind ?? "unknown"}] ${d.text}`.trim(),
          { dedupeKey: `${jobKey}:user` },
        ),
      )
      .catch(() => {})
    console.warn(
      `[queue] агент на паузе — автоответ не отправлен. workspace=${d.workspaceId} agent=${d.agentId} channel=telegram`,
    )
    return { ok: true }
  }

  // Голосовое или фото → текст, до всех веток ниже: перехват оператором,
  // карточка лида, CRM, база знаний и язык ответа работают с текстом. Сначала
  // бан и квота — забаненному или исчерпавшему лимит воркспейсу модель не
  // зовём; сообщение уходит дальше меткой «[voice]», и ветки ниже решают сами:
  // молчать или ответить про лимит.
  let ragQuery: string | null = null
  let languageHint: string | null = null
  let mediaUsage = { inputTokens: 0, outputTokens: 0 }
  let mediaFailure: MediaFailure = "unsupported"
  if (d.kind === "media") {
    const label = `[${d.mediaKind ?? "unknown"}]`
    if ((await isOwnerBanned(d.workspaceId)) || !(await isWithinQuota(d.workspaceId))) {
      d = { ...d, kind: "text", text: d.text ? `${label} ${d.text}` : label }
    } else {
      const res = album
        ? await albumToText(album, agent.language)
        : await mediaToText(d, agent.language)
      if (res.ok) {
        d = { ...d, kind: "text", text: res.stored }
        ragQuery = res.query
        languageHint = res.languageHint
        mediaUsage = res.usage
      } else if (d.text.trim()) {
        // Вложение не прочиталось, но человек написал подпись — отвечаем на
        // слова, как до появления голосовых и фото.
        d = { ...d, kind: "text" }
      } else {
        d = { ...d, kind: "unsupported" }
        mediaFailure = res.reason
      }
    }
  }

  // Носитель — из payload: ровно одно из botId/accountId задано (см. схему
  // payload'а). Диалоги бота, бизнес-аккаунта и личного номера не склеиваются,
  // и ответ оператора уходит туда, откуда пришёл вопрос.
  const conv = await loadTelegramConversation(
    d.workspaceId,
    d.agentId,
    d.chatId,
    d.contactName,
    convCarrier,
  )

  // A workflow handoff node parked this conversation with a human. Keep the
  // transcript and CRM flowing, but send no auto-reply of any kind.
  // Перехват оператором: либо диалог помечен handoff, либо владелец прямо
  // сейчас печатает в этом чате со своего личного аккаунта (holdActive).
  if (conv.status === "handoff" || d.holdActive) {
    // Повтор, а владелец успел снова перехватить диалог — молчим.
    if (d.replay) return { ok: true }
    const text = d.kind === "unsupported" ? `[${d.mediaKind ?? "unknown"}]` : d.text
    await saveTelegramMessage(conv.id, "user", text, { dedupeKey: `${jobKey}:user` })
    await syncLeadIfNew(conv, text)
    // Расшифровку для оператора делала платная модель, а ответа, который
    // списал бы сообщение, здесь не будет. Без списания поток голосовых в
    // перехваченный диалог звал бы модель бесконечно: квота не расходуется,
    // и проверка isWithinQuota перед расшифровкой его никогда не остановит.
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
    // Бот здесь молчит — значит, клиенту ответит только человек. Раньше
    // владелец узнавал об этом, лишь случайно зайдя в кабинет. holdActive —
    // владелец прямо сейчас печатает сам: будить его незачем.
    if (conv.status === "handoff" && !d.holdActive) {
      await alertOwner({
        kind: "waiting",
        workspaceId: d.workspaceId,
        conversationId: conv.id,
        botId: d.botId ?? null,
        senderChatId: d.chatId,
        contactName: d.contactName,
        username: d.username,
        text,
      })
    }
    return { ok: true }
  }

  // Человек оставил номер кнопкой «оставить номер» (или переслал контакт).
  // Это заявка: номер — в диалог, карточка — владельцу сразу, клиенту —
  // короткое «спасибо». Без модели и без списания с тарифа.
  if (d.kind === "contact" && d.contact) {
    const lang = resolveLang(d.languageCode, agent.language)
    if (!d.replay) {
      await saveTelegramMessage(conv.id, "user", d.text, { dedupeKey: `${jobKey}:user` })
    }
    await db
      .update(schema.conversations)
      .set({ contactPhone: d.contact.phone, contactUsername: d.username ?? null })
      .where(eq(schema.conversations.id, conv.id))
    await syncLeadIfNew(conv, d.text)
    // Карточка — ошибка не должна стоить клиенту «спасибо».
    try {
      const [botRow] = await db
        .select({ notifyChatId: schema.telegramBots.notifyChatId })
        .from(schema.telegramBots)
        .where(eq(schema.telegramBots.id, d.botId ?? ""))
        .limit(1)
      if (botRow?.notifyChatId && botRow.notifyChatId !== d.chatId) {
        const card: TelegramOutboundPayload = {
          botId: d.botId,
          accountId: d.accountId,
          chatId: botRow.notifyChatId,
          conversationId: conv.id,
          text: contactCard({
            phone: d.contact.phone,
            contactName: d.contact.name ?? d.contactName,
            username: d.username,
            own: d.contact.own,
            link: cabinetLink(conv.id),
          }),
        }
        await getQueue(QUEUE.telegramOutbound).add("lead", card, { jobId: `contact-${job.id}` })
      }
    } catch (e) {
      console.error("[queue] карточка заявки с номером не ушла:", e)
    }
    const thanks = contactThanks(lang)
    await saveTelegramMessage(conv.id, "assistant", thanks, {
      dedupeKey: `${jobKey}:assistant`,
    })
    const out: TelegramOutboundPayload = {
      ...carrier,
      chatId: d.chatId,
      conversationId: conv.id,
      text: thanks,
      removeKeyboard: true,
    }
    await getQueue(QUEUE.telegramOutbound).add("outbound", out, { jobId: `in-${job.id}` })
    return { ok: true }
  }

  // Бот-продавец Replyra: пока человек не оставил номер, под ответами висит
  // кнопка «оставить номер» — разговор должен заканчиваться заявкой.
  const contactButton =
    !conv.contactPhone && !d.businessConnectionId && (await isSalesBot(d.botId))
      ? CONTACT_BUTTON[resolveLang(d.languageCode, agent.language)]
      : undefined

  // Ссылки бота-продавца: /start staff_<код> (владелец привязывает чат к
  // уведомлениям) и /start req_<заявка> (клиент пришёл из заявки на тариф).
  // Отвечаем сами, до ИИ: подтверждение заявки должно быть мгновенным и
  // точным — тариф, период и сумма из базы, а не пересказ модели.
  const payload = d.kind !== "unsupported" && !d.businessConnectionId ? startPayload(d.text) : null

  // Гость отсканировал QR-табличку в заведении. Отвечаем готовым приветствием
  // (как на голый /start — мгновенно и без токенов) и помечаем диалог: дальше
  // жалобу агент сразу передаёт владельцу (QR_COMPLAINT_RULE).
  if (isQrStart(payload)) {
    if (!d.replay) {
      await saveTelegramMessage(conv.id, "user", d.text, { dedupeKey: `${jobKey}:user` })
    }
    if (conv.source !== "qr") {
      await db
        .update(schema.conversations)
        .set({ source: "qr" })
        .where(eq(schema.conversations.id, conv.id))
    }
    const greeting = qrGreeting(resolveLang(d.languageCode, agent.language))
    await saveTelegramMessage(conv.id, "assistant", greeting, {
      dedupeKey: `${jobKey}:assistant`,
    })
    const hello: TelegramOutboundPayload = {
      ...carrier,
      chatId: d.chatId,
      conversationId: conv.id,
      text: greeting,
    }
    await getQueue(QUEUE.telegramOutbound).add("outbound", hello, { jobId: `in-${job.id}` })
    return { ok: true }
  }

  if (payload && (await isSalesBot(d.botId))) {
    const link = parseSalesLink(payload)
    const reply =
      (link &&
        (await handleSalesLink(link, {
          chatId: d.chatId,
          languageCode: d.languageCode,
          conversationId: conv.id,
        }))) ??
      startGreeting(agent.name, d.languageCode, agent.language)
    if (!d.replay) {
      await saveTelegramMessage(conv.id, "user", d.text, { dedupeKey: `${jobKey}:user` })
    }
    await saveTelegramMessage(conv.id, "assistant", reply, { dedupeKey: `${jobKey}:assistant` })
    const out: TelegramOutboundPayload = {
      ...carrier,
      chatId: d.chatId,
      conversationId: conv.id,
      text: reply,
      contactButton,
    }
    await getQueue(QUEUE.telegramOutbound).add("outbound", out, { jobId: `in-${job.id}` })
    return { ok: true }
  }

  // /start — служебная команда Telegram, а не вопрос покупателя. Отвечаем
  // готовым приветствием: мгновенно, без токенов и на языке человека.
  // Раньше команда уезжала в модель как обычное сообщение и возвращалась
  // ПО-АНГЛИЙСКИ — латиница «/start» уводила определение языка в en. А это
  // первое, что видит от продукта каждый новый человек.
  if (d.kind !== "unsupported" && isStartCommand(d.text)) {
    if (!d.replay) {
      await saveTelegramMessage(conv.id, "user", d.text, { dedupeKey: `${jobKey}:user` })
    }
    const greeting = startGreeting(agent.name, d.languageCode, agent.language)
    await saveTelegramMessage(conv.id, "assistant", greeting, {
      dedupeKey: `${jobKey}:assistant`,
    })
    const hello: TelegramOutboundPayload = {
      ...carrier,
      chatId: d.chatId,
      conversationId: conv.id,
      text: greeting,
      contactButton,
    }
    await getQueue(QUEUE.telegramOutbound).add("outbound", hello, { jobId: `in-${job.id}` })
    return { ok: true }
  }

  // Non-text message: the bot can't read it yet, but silence looks broken to
  // the customer. Record it in the transcript and answer with a fallback. No
  // AI call, so no quota is consumed.
  if (d.kind === "unsupported") {
    const label = d.mediaKind ?? "unknown"
    const fallbackText = mediaFailureReply(
      mediaFailure,
      resolveLang(d.languageCode, agent.language),
    )
    await saveTelegramMessage(conv.id, "user", `[${label}]`, {
      dedupeKey: `${jobKey}:user`,
    })
    await syncLeadIfNew(conv, `[${label}]`)
    await saveTelegramMessage(conv.id, "assistant", fallbackText, {
      dedupeKey: `${jobKey}:assistant`,
    })
    const fallback: TelegramOutboundPayload = {
      ...carrier,
      chatId: d.chatId,
      conversationId: conv.id,
      text: fallbackText,
    }
    await getQueue(QUEUE.telegramOutbound).add("outbound", fallback, {
      jobId: `in-${job.id}`,
    })
    return { ok: true }
  }

  // Повтор из кабинета отвечает на сообщение, которое уже в транскрипте:
  // второй строки клиента и второго лида не нужно.
  if (!d.replay) {
    await saveTelegramMessage(conv.id, "user", d.text, {
      dedupeKey: `${jobKey}:user`,
    })
    // Best-effort CRM sync (idempotent — fires only on first message).
    await syncLeadIfNew(conv, d.text)
  }

  // Новый человек — карточка владельцу в личку. Раньше он узнавал о лиде,
  // только если сам заходил в кабинет: спросивший про Enterprise в три ночи
  // оставался незамеченным до утра. Пометка в разговоре, а не счётчик
  // сообщений, — переживает ретраи, поэтому уведомление уходит ровно один раз.
  //
  // Ошибка здесь не должна стоить клиенту ответа: уведомление — приятное
  // дополнение, а не работа. Поэтому всё в try и без throw.
  try {
    const [botRow] = await db
      .select({ notifyChatId: schema.telegramBots.notifyChatId })
      .from(schema.telegramBots)
      .where(eq(schema.telegramBots.id, d.botId ?? ""))
      .limit(1)
    if (
      shouldNotifyOwner({
        notifyChatId: botRow?.notifyChatId ?? null,
        incomingChatId: d.chatId,
        alreadyNotified: Boolean(conv.leadNotifiedAt),
      })
    ) {
      await db
        .update(schema.conversations)
        .set({ leadNotifiedAt: new Date(), contactUsername: d.username ?? null })
        .where(eq(schema.conversations.id, conv.id))
      // Карточка уходит владельцу в его чат с ботом — от имени бота, даже если
      // клиент писал в бизнес-аккаунт: самому себе от себя Telegram не доставит.
      const card: TelegramOutboundPayload = {
        botId: d.botId,
        accountId: d.accountId,
        chatId: botRow.notifyChatId as string,
        conversationId: conv.id,
        text: leadCard({
          contactName: d.contactName,
          username: d.username,
          text: d.text,
          link: cabinetLink(conv.id),
        }),
      }
      await getQueue(QUEUE.telegramOutbound).add("lead", card, { jobId: `lead-${conv.id}` })
    }
  } catch (e) {
    console.error("[queue] уведомление о лиде не ушло:", e)
  }

  // Бан владельца — раньше квоты. У квоты есть свой ответ покупателю («лимит
  // исчерпан, ответит менеджер»), а забаненный воркспейс обязан молчать:
  // решение владельца платформы не выносится наружу. Сообщение уже сохранено,
  // пропускаем только ответ.
  if (await isOwnerBanned(d.workspaceId)) {
    console.warn(
      `[queue] владелец забанен — ответа нет. workspace=${d.workspaceId} channel=telegram`,
    )
    return { ok: true }
  }

  // Quota gate: stop before the costly AI call if the workspace is over its
  // monthly allowance. The user message is already persisted, so the lead and
  // history are not lost — only the auto-reply is skipped.
  if (!(await isWithinQuota(d.workspaceId))) {
    // Going quiet used to leave no trace at all: no log, no metric, no event.
    // On message 501 of a free plan the bot simply stopped answering, the
    // owner was never told, and support had nothing to look at. The customer
    // message is already saved, so only the auto-reply is skipped.
    console.warn(
      `[queue] quota exceeded — no reply sent. workspace=${d.workspaceId} conversation=${conv.id} channel=telegram`,
    )
    // Покупателю всё-таки отвечаем — один раз на диалог. Он написал живому
    // бизнесу и получил тишину: для него это не «лимит тарифа», а «мне не
    // ответили». Дедуп по conversation, чтобы не слать это на каждое
    // следующее сообщение.
    const saved = await saveTelegramMessage(conv.id, "assistant", QUOTA_REPLY, {
      dedupeKey: `quota:${conv.id}`,
    })
    if (saved.inserted) {
      const quotaReply: TelegramOutboundPayload = {
        ...carrier,
        chatId: d.chatId,
        conversationId: conv.id,
        text: QUOTA_REPLY,
      }
      await getQueue(QUEUE.telegramOutbound).add("outbound", quotaReply, {
        jobId: `quota-${conv.id}`,
      })
    }
    return { ok: true }
  }

  // Потолок ответов на один чат в час — до сценария и до модели: и то и другое
  // стоит владельцу сообщения с тарифа. Сообщение клиента уже сохранено.
  // Клиенту — одна нейтральная фраза за час (дедуп по номеру часа), а не
  // тишина: настоящий покупатель, который просто много пишет, должен знать,
  // что его не бросили.
  const slot = await takeReplySlot(conv.id)
  if (!slot.allowed) {
    console.warn(
      `[queue] потолок ответов на чат выбран — автоответа нет. workspace=${d.workspaceId} conversation=${conv.id} channel=telegram`,
    )
    const savedCap = await saveTelegramMessage(conv.id, "assistant", QUOTA_REPLY, {
      dedupeKey: `cap:${conv.id}:${slot.bucket}`,
    })
    if (savedCap.inserted) {
      const capReply: TelegramOutboundPayload = {
        ...carrier,
        chatId: d.chatId,
        conversationId: conv.id,
        text: QUOTA_REPLY,
      }
      await getQueue(QUEUE.telegramOutbound).add("outbound", capReply, {
        jobId: `cap-${conv.id}-${slot.bucket}`,
      })
    }
    return { ok: true }
  }

  // Workflow path: an enabled workflow intercepts the message and owns reply
  // generation from here (AI/message/condition/... nodes). Deterministic jobId
  // so a retried inbound job can't start a second run.
  const wf = await getEnabledWorkflow(d.workspaceId, d.agentId)
  if (wf) {
    const run: WorkflowExecutePayload = {
      workflowId: wf.id,
      workspaceId: d.workspaceId,
      agentId: d.agentId,
      conversationId: conv.id,
      target: { channel: "telegram", ...carrier, chatId: d.chatId },
      text: d.text,
      vars: {},
      stepBase: 0,
    }
    await getQueue(QUEUE.workflow).add("execute", run, { jobId: `wf-${job.id}` })
    return { ok: true }
  }

  // «Печатает…», пока ищем по базе знаний и ждём модель (2–4 с, бывает дольше).
  // Остановится сам по потолку, если задача упадёт до stop().
  const typing = keepTyping(d)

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
  // Model is decided by the workspace's PLAN, not the agent's stored choice:
  // higher plan → more capable model. Resolved per message, so an upgrade (or
  // an admin plan change) applies to the very next reply.
  const model = await getWorkspaceModel(d.workspaceId)
  // Выжимка из базы знаний ищется здесь, а не оставляется на усмотрение
  // модели: gemini-3.1-flash-lite (free/start) не зовёт searchKnowledge и
  // отвечает общими словами при том, что ответ есть в документе.
  // Сбой поиска по базе знаний не должен стоить клиенту ответа. Внутри —
  // обращение к эмбеддинг-модели через шлюз: любой 429, 5xx или таймаут
  // валил задачу целиком, и сообщение оставалось без ответа вообще.
  // Правильная деградация — ответить без базы знаний, а не промолчать.
  const knowledgeContext = kb
    ? await buildKnowledgeContext({ workspaceId: d.workspaceId, query: ragQuery ?? d.text }).catch(
        (e) => {
          console.warn(`[queue] база знаний недоступна, отвечаем без неё: ${(e as Error).message}`)
          return NO_KNOWLEDGE_DIRECTIVE
        },
      )
    : NO_KNOWLEDGE_DIRECTIVE
  const reply = await generateAgentReply(
    {
      model,
      systemPrompt: composeSystemPrompt({
        ownPrompt: agent.systemPrompt,
        name: agent.name,
        language: agent.language,
        customerMessage: languageHint ?? d.text,
        extraRules:
          [
            conv.source === "qr" ? QR_COMPLAINT_RULE : "",
            languageHint ? MEDIA_REPLY_RULE : "",
            // Личный номер владельца: туда пишут не только клиенты.
            convCarrier === "account" ? PERSONAL_ACCOUNT_RULE : "",
            outOfHoursRule(agent.hoursJson) ?? "",
          ]
            .filter(Boolean)
            .join(" ") || undefined,
      }),
      temperature: agent.temperature / 100,
      workspaceId: d.workspaceId,
      agentId: d.agentId,
      ragEnabled: Boolean(kb),
      knowledgeContext,
      // Передача человеку (requestHuman) и пробелы базы знаний.
      conversationId: conv.id,
      channel: "telegram",
      question: ragQuery ?? d.text,
    },
    history,
  ).finally(() => typing.stop())

  // Пустой ответ модели — не ответ. Раньше он всё равно сохранялся, списывал
  // сообщение из квоты и уходил в исходящую очередь, где Telegram отклонял
  // пустой текст: клиент не получал ничего, владелец видел пустую реплику в
  // переписке и минус сообщение с тарифа. Такое бывает при жёстком лимите
  // токенов и на моделях с длинным «рассуждением».
  // Личный аккаунт: модель решила, что сообщение не по делу (друг, родные,
  // спам). Молчим — владелец ответит сам. Ни реплики в переписке, ни списания
  // с тарифа: ответа клиент не получал.
  if (convCarrier === "account" && isNoReply(reply.text)) {
    console.log(
      `[queue] личный аккаунт: сообщение не по делу — автоответа нет. workspace=${d.workspaceId} conversation=${conv.id}`,
    )
    return { ok: true }
  }

  if (!reply.text.trim()) {
    console.warn(
      `[queue] модель вернула пустой ответ — квота не списана. workspace=${d.workspaceId} conversation=${conv.id}`,
    )
    const emptyFallback: TelegramOutboundPayload = {
      ...carrier,
      chatId: d.chatId,
      conversationId: conv.id,
      text: QUOTA_REPLY,
    }
    const savedEmpty = await saveTelegramMessage(conv.id, "assistant", QUOTA_REPLY, {
      dedupeKey: `${jobKey}:empty`,
    })
    if (savedEmpty.inserted) {
      await getQueue(QUEUE.telegramOutbound).add("outbound", emptyFallback, {
        jobId: `empty-${job.id}`,
      })
    }
    return { ok: true }
  }

  // Deliver exactly what was persisted. On a stall/retry the reply is
  // regenerated (temperature>0), but the assistant row is already saved, so
  // `saved.text` is the FIRST reply — enqueue that, not the fresh one, or the
  // customer receives a different message than the transcript records.
  const saved = await saveTelegramMessage(conv.id, "assistant", reply.text, {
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

  const out: TelegramOutboundPayload = {
    ...carrier,
    chatId: d.chatId,
    conversationId: conv.id,
    text: saved.text,
    contactButton,
  }
  // Deterministic jobId so a retried inbound job can't enqueue duplicate sends.
  await getQueue(QUEUE.telegramOutbound).add("outbound", out, {
    jobId: `in-${job.id}`,
  })
  // Агент сохранил заказ — владельцу уходит карточка: кто, что и куда везти.
  if (reply.orderId) {
    await alertOwnerAboutOrder({
      workspaceId: d.workspaceId,
      orderId: reply.orderId,
      conversationId: conv.id,
      botId: d.botId ?? null,
      senderChatId: d.chatId,
    })
  }
  // Агент передал диалог человеку по просьбе клиента — владелец узнаёт сразу,
  // как и от узла «Оператору» в сценарии.
  if (reply.handedOff) {
    await alertOwner({
      kind: "handoff",
      workspaceId: d.workspaceId,
      conversationId: conv.id,
      botId: d.botId ?? null,
      senderChatId: d.chatId,
      contactName: d.contactName,
      username: d.username,
      text: d.text,
    })
  }
  return { ok: true }
}
