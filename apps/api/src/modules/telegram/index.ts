import { db, schema } from "@replyra/db"
import { QUEUE, type TelegramInboundPayload, getQueue } from "@replyra/queues"
import { decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { Bot, webhookCallback } from "grammy"
import type { Message, UserFromGetMe } from "grammy/types"
import { clientIpOf } from "../../lib/client-ip"
import {
  isMissingBot,
  isWebhookMissBlocked,
  recordWebhookMiss,
  rememberMissingBot,
} from "../../lib/request-limit"
import { isTelegramIp } from "../../lib/telegram-ip"
import { activateAgentOnChannelConnect, getAgent } from "../../services/agents"
import { checkChannelLimit } from "../../services/plan-limits"
import {
  TelegramError,
  connectBot,
  createNotifyLink,
  deleteBot,
  disableNotify,
  findExistingBotByToken,
  getBotRecord,
  listBots,
  markBotNoAgent,
} from "../../services/telegram"
import {
  TelegramAccountError,
  completeLogin,
  deleteAccount,
  isMtprotoConfigured,
  listAccounts,
  setReplyToContacts,
  startLogin,
} from "../../services/telegram-account"
import {
  enableBusinessUpdates,
  getBusinessConnection,
  holdBusinessChat,
  isBusinessChatHeld,
  saveBusinessConnection,
} from "../../services/telegram-business"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/** id ботов — crypto.randomUUID (packages/db/src/schema/telegram.ts). Всё, что
 *  не UUID, заведомо не наш бот: отбиваем до запроса в базу. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Name the attachment on a non-text message, for the fallback reply and for
 *  the transcript. Order matters: Telegram sets `document` alongside some
 *  richer types, so the specific ones are checked first. */
function mediaKindOf(msg: object): string {
  const m = msg as Record<string, unknown>
  for (const k of [
    "photo",
    "voice",
    "video_note",
    "video",
    "audio",
    "sticker",
    "animation",
    "document",
    "location",
    "contact",
    "poll",
  ]) {
    if (m[k]) return k
  }
  return "unknown"
}

/** Картинки, которые понимает модель. GIF, SVG и прочее — как раньше, заглушкой. */
const READABLE_IMAGE = /^image\/(jpeg|png|webp|heic|heif)$/

/**
 * Вложение, которое агент читает сам: голосовое или фото. Файл здесь не
 * скачиваем — вебхук должен ответить Telegram быстро, — а передаём fileId
 * воркеру. Картинка, отправленная «файлом» (без сжатия), — тоже фото.
 */
function readableMedia(msg: Message): Pick<TelegramInboundPayload, "mediaKind" | "media"> | null {
  if (msg.voice) {
    return {
      mediaKind: "voice",
      media: {
        fileId: msg.voice.file_id,
        mimeType: msg.voice.mime_type,
        durationSec: msg.voice.duration,
        fileSize: msg.voice.file_size,
      },
    }
  }
  // Telegram присылает несколько размеров одного фото; последний — самый крупный.
  const photo = msg.photo?.at(-1)
  if (photo) {
    return {
      mediaKind: "photo",
      media: { fileId: photo.file_id, mimeType: "image/jpeg", fileSize: photo.file_size },
    }
  }
  const doc = msg.document
  if (doc?.mime_type && READABLE_IMAGE.test(doc.mime_type)) {
    return {
      mediaKind: "photo",
      media: { fileId: doc.file_id, mimeType: doc.mime_type, fileSize: doc.file_size },
    }
  }
  return null
}

/**
 * Сообщение Telegram → задача входящего воркера. Одно правило для чатов бота и
 * бизнес-аккаунта: голосовое и фото агент читает сам, подпись к прочему
 * вложению — обычный вопрос, а вложение без слов — честная заглушка.
 */
function inboundFromMessage(
  msg: Message,
  base: Pick<TelegramInboundPayload, "botId" | "workspaceId" | "agentId">,
): TelegramInboundPayload {
  const common = {
    ...base,
    chatId: String(msg.chat.id),
    contactName: msg.from?.first_name,
    languageCode: msg.from?.language_code,
    username: msg.from?.username,
  }
  if (msg.text !== undefined) return { ...common, text: msg.text, kind: "text" }

  // Номер телефона — кнопкой «оставить номер» или пересланной визиткой. Это
  // заявка, а не вопрос: воркер сохранит номер и сразу сообщит владельцу.
  if (msg.contact?.phone_number) {
    const c = msg.contact
    const phone = c.phone_number.startsWith("+") ? c.phone_number : `+${c.phone_number}`
    const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || undefined
    return {
      ...common,
      kind: "contact",
      mediaKind: "contact",
      text: `📱 ${phone}`,
      contact: { phone, name, own: c.user_id !== undefined && c.user_id === msg.from?.id },
    }
  }

  // Часть альбома — любая: фото, видео, документ. Воркер соберёт альбом
  // по media_group_id и ответит на него один раз, а не на каждую часть.
  const album = msg.media_group_id
    ? { mediaGroupId: msg.media_group_id, messageId: msg.message_id }
    : {}
  // Голосовое и фото воркер превратит в текст — вместе с подписью, чтобы
  // «сколько стоит вот это?» пришло к агенту вместе с тем, что на фото.
  const readable = readableMedia(msg)
  if (readable) {
    return { ...common, text: msg.caption?.trim() ?? "", kind: "media", ...readable, ...album }
  }

  // Подпись к фото или документу — это обычный вопрос клиента: «сколько
  // стоит вот это платье?» с фотографией. Раньше текст подписи молча
  // выбрасывался (text: ""), в транскрипт попадал литерал «[photo]», в
  // CRM уходил тот же мусор, а клиент получал «умею читать только
  // текстовые сообщения» — на заданный по-русски вопрос.
  //
  // Остальные вложения (видео, документ, стикер) мы не понимаем и честно об этом скажем,
  // если кроме него ничего нет. Но если человек написал словами — надо
  // отвечать на слова.
  const caption = msg.caption?.trim()
  if (caption) {
    // mediaKind — что было под подписью, для метки в переписке альбома.
    return { ...common, text: caption, kind: "text", mediaKind: mediaKindOf(msg), ...album }
  }
  return { ...common, text: "", kind: "unsupported", mediaKind: mediaKindOf(msg), ...album }
}

export const telegramModule = new Elysia({ prefix: "/telegram", tags: ["telegram"] })
  .use(authPlugin)
  .get(
    "/bots",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return listBots(ws.id)
    },
    { auth: true },
  )
  .post(
    "/bots",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Агент — только из этого воркспейса, и до getMe/setWebhook: иначе бот
      // привязывался к чужому или несуществующему агенту и молча не отвечал.
      if (body.agentId && !(await getAgent(ws.id, body.agentId))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      // Лимит каналов проверяем только для НОВОГО подключения. Переподключение
      // своего же бота (сменить агента, обновить токен после /revoke) новых
      // каналов не добавляет, а на Free и Start с лимитом в один канал
      // упиралось в «лимит исчерпан» и становилось невозможным.
      const already = await findExistingBotByToken(ws.id, body.token)
      const limitCheck = already
        ? { allowed: true, used: 0, limit: 0, reason: undefined }
        : await checkChannelLimit(ws.id, "telegram")
      if (!limitCheck.allowed) {
        set.status = 403
        return {
          error: limitCheck.reason ?? "channel_limit_reached",
          limit: limitCheck.limit,
        }
      }
      try {
        const row = await connectBot(ws.id, body.agentId ?? null, body.token)
        // Канал подключён — агент перестаёт быть черновиком.
        await activateAgentOnChannelConnect(ws.id, body.agentId ?? null)
        set.status = 201
        return { id: row.id, botUsername: row.botUsername, status: row.status }
      } catch (e) {
        set.status = 400
        return { error: e instanceof TelegramError ? e.code : "connect_failed" }
      }
    },
    {
      auth: true,
      body: t.Object({
        token: t.String(),
        agentId: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    },
  )
  /* Уведомления владельцу в его же боте: новые клиенты и те, кто ждёт человека. */
  .post(
    "/bots/:id/notify-link",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const url = await createNotifyLink(ws.id, params.id)
      if (!url) {
        set.status = 404
        return { error: "bot_not_found" }
      }
      return { url }
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  .delete(
    "/bots/:id/notify",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await disableNotify(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  /* Подписать бота на бизнес-апдейты (боты, подключённые раньше, их не получают). */
  .post(
    "/bots/:id/business",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const res = await enableBusinessUpdates(ws.id, params.id)
      if (res === "not_found") {
        set.status = 404
        return { error: "bot_not_found" }
      }
      if (res === "failed") {
        set.status = 502
        return { error: "setwebhook_failed" }
      }
      return { ok: true }
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  .delete(
    "/bots/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await deleteBot(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /* ── Personal Telegram accounts (MTProto) ────────────────────────
     Login is a conversation: phone → code → (2FA password) → session.
     The half-finished login lives in Redis between these two calls; the
     cloud password is used to complete it and never stored. ───────── */

  .get(
    "/accounts",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      // Never expose sessionEncrypted — it is full account access.
      const rows = await listAccounts(ws.id)
      return {
        // Without TELEGRAM_API_ID/HASH the login can only ever fail. The UI
        // needs to say so up front instead of offering a form that dead-ends
        // after the customer has already typed their phone number.
        configured: isMtprotoConfigured(),
        accounts: rows.map((r) => ({
          id: r.id,
          phone: r.phone,
          tgUsername: r.tgUsername,
          agentId: r.agentId,
          status: r.status,
          lastError: r.lastError,
          replyToContacts: r.replyToContacts,
          connectedAt: r.connectedAt,
        })),
      }
    },
    { auth: true },
  )

  .post(
    "/accounts/login",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // До отправки кода в Telegram — см. POST /bots.
      if (body.agentId && !(await getAgent(ws.id, body.agentId))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      const limitCheck = await checkChannelLimit(ws.id, "telegram")
      if (!limitCheck.allowed) {
        set.status = 403
        return {
          error: limitCheck.reason ?? "channel_limit_reached",
          limit: limitCheck.limit,
        }
      }
      try {
        await activateAgentOnChannelConnect(ws.id, body.agentId ?? null)
        return await startLogin(ws.id, body.agentId ?? null, body.phone.trim())
      } catch (e) {
        set.status = 400
        return { error: e instanceof TelegramAccountError ? e.code : "login_failed" }
      }
    },
    {
      auth: true,
      body: t.Object({
        phone: t.String(),
        agentId: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    },
  )

  .post(
    "/accounts/verify",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      try {
        const res = await completeLogin(ws.id, body.pendingId, body.code.trim(), body.password)
        if ("needsPassword" in res) return { needsPassword: true }
        return {
          id: res.account.id,
          phone: res.account.phone,
          tgUsername: res.account.tgUsername,
          status: res.account.status,
        }
      } catch (e) {
        set.status = 400
        return { error: e instanceof TelegramAccountError ? e.code : "login_failed" }
      }
    },
    {
      auth: true,
      body: t.Object({
        pendingId: t.String(),
        code: t.String(),
        // Present only when Telegram answered SESSION_PASSWORD_NEEDED.
        password: t.Optional(t.String()),
      }),
    },
  )

  // Переключатель «отвечать контактам»: по умолчанию агент не отвечает тем,
  // кто у владельца в записной книжке (родные, друзья).
  .patch(
    "/accounts/:id",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const found = await setReplyToContacts(ws.id, params.id, body.replyToContacts)
      if (!found) {
        set.status = 404
        return { error: "account_not_found" }
      }
      return { ok: true, replyToContacts: body.replyToContacts }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ replyToContacts: t.Boolean() }),
    },
  )
  .delete(
    "/accounts/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await deleteAccount(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  // Public webhook — NO auth macro; validated by Telegram secret token.
  .post(
    "/webhook/:botId",
    async ({ params, request, set }) => {
      // Секрет Telegram хранится в самой записи бота, то есть проверить его,
      // не прочитав базу, нельзя — а маршрут открыт всем и исключён из общего
      // потолка. Поэтому до похода в базу отбиваем два дешёвых случая:
      // заведомо не-UUID (id ботов — crypto.randomUUID) и адреса, которые уже
      // набрали лимит промахов. Настоящий Telegram промахов не делает.
      if (!UUID_RE.test(params.botId)) return new Response(null, { status: 404 })
      const ip = clientIpOf(request)
      if (await isWebhookMissBlocked(ip)) {
        set.status = 429
        return { error: "too_many_requests" }
      }

      // Промахи с адресов самого Telegram не считаем: это апдейты бота,
      // удалённого без снятия вебхука (или со сменённым секретом). Адреса у
      // Telegram общие для всех ботов — счётчик заблокировал бы и наших.
      const fromTelegram = isTelegramIp(ip)
      // Бота с этим id уже искали и не нашли — в базу не идём. Промах с
      // адреса Telegram иначе стоил бы запроса в Postgres на каждый апдейт
      // чужого бота, направленного сюда (подробности у isMissingBot).
      if (await isMissingBot(params.botId)) {
        if (!fromTelegram) await recordWebhookMiss(ip)
        return new Response(null, { status: 404 })
      }
      const rec = await getBotRecord(params.botId)
      if (!rec) {
        // Запоминаем только промахи с адресов Telegram: остальных и так режет
        // счётчик по IP, а ключ на каждый выдуманный UUID с каждого адреса —
        // это рост Redis за чужой счёт, и Redis общий с очередями (noeviction).
        if (fromTelegram) await rememberMissingBot(params.botId)
        else await recordWebhookMiss(ip)
        return new Response(null, { status: 404 })
      }

      // Бот остался без агента — обычно потому, что агента удалили: внешний
      // ключ telegram_bots.agent_id объявлен ON DELETE SET NULL. Раньше здесь
      // молча отдавался 404: Telegram ретраил и выбрасывал сообщения, клиент
      // не получал ничего, в кабинете бот светился зелёным «active», а в логах
      // не оставалось ни строки — return стоял до всякого логирования.
      //
      // 200, а не 404: на 404 Telegram будет ретраить, а чинить тут нечего —
      // отвечать физически некому. Помечаем бота, чтобы поломка стала видна
      // владельцу вместо тишины.
      if (!rec.agentId) {
        await markBotNoAgent(params.botId)
        console.warn(`[api] telegram: бот без агента — сообщение отброшено. bot=${params.botId}`)
        return new Response(null, { status: 200 })
      }

      // Secret-token check BEFORE decrypt — reject unauthorized callers before
      // any AES work or token exposure.
      const provided = request.headers.get("x-telegram-bot-api-secret-token")
      if (provided !== rec.webhookSecret) {
        if (!fromTelegram) await recordWebhookMiss(ip)
        set.status = 401
        return { error: "bad_secret" }
      }

      const token = decryptSecret(rec.botTokenEncrypted)
      const agentId = rec.agentId
      // Webhook mode REQUIRES botInfo (grammy throws "Bot information
      // unavailable" otherwise) and we must not call getMe per request. Only
      // id/username matter for dispatch — synthesize and cast.
      const botInfo = {
        id: Number(token.split(":")[0]),
        is_bot: true,
        first_name: rec.botUsername ?? "bot",
        username: rec.botUsername ?? "bot",
      } as unknown as UserFromGetMe
      const bot = new Bot(token, { botInfo })

      // Deterministic jobId per Telegram update. Telegram re-delivers an update
      // on any non-200 or timeout; BullMQ drops the duplicate add, so a
      // re-delivery can't produce a second AI reply or a second billed message.
      const enqueue = (payload: TelegramInboundPayload, updateId: number) =>
        getQueue(QUEUE.telegramInbound).add("inbound", payload, {
          jobId: `tg:${rec.id}:${updateId}`,
        })

      const base = { botId: rec.id, workspaceId: rec.workspaceId, agentId }

      bot.on("message", async (ctx) => {
        await enqueue(inboundFromMessage(ctx.message, base), ctx.update.update_id)
      })

      // Оценка диалога клиентом: 👍/👎 под ответом агента. Задача — только
      // запись оценки: клавиатура уже была отправлена, сессий это не касается.
      bot.on("callback_query:data", async (ctx) => {
        const data = ctx.callbackQuery.data ?? ""
        const m = /^csat:([0-9a-f-]{36}):(-1|1)$/.exec(data)
        if (!m) return
        const [, conversationId, score] = m
        // Оценить может только участник чата: чужой chat id молча игнорируем.
        const [conv] = await db
          .select({
            workspaceId: schema.conversations.workspaceId,
            externalChatId: schema.conversations.externalChatId,
          })
          .from(schema.conversations)
          .where(eq(schema.conversations.id, conversationId))
          .limit(1)
        if (!conv || conv.workspaceId !== rec.workspaceId) return
        if (conv.externalChatId !== String(ctx.callbackQuery.from.id)) return
        await db
          .update(schema.conversations)
          .set({ csat: Number(score), csatAt: new Date() })
          .where(eq(schema.conversations.id, conversationId))
        try {
          await ctx.answerCallbackQuery({ text: "Спасибо!" })
        } catch {
          // answerCallbackQuery иногда спорит о таймаутах — оценка уже записана.
        }
      })

      // Telegram Business: владелец подключил бота к своему аккаунту (или
      // поменял права, или отключил). Запоминаем — по этой строке решаем,
      // можно ли отвечать, и отличаем самого владельца от его клиентов.
      bot.on("business_connection", async (ctx) => {
        await saveBusinessConnection(rec, ctx.businessConnection)
      })

      // Сообщение в чате бизнес-аккаунта: клиент написал магазину, а не боту.
      bot.on("business_message", async (ctx) => {
        const msg = ctx.businessMessage
        const chatId = String(msg.chat.id)
        const conn = await getBusinessConnection(msg.business_connection_id ?? "", rec.id)
        if (!conn?.isEnabled) return
        // Пишет сам владелец — он ведёт этот чат, бот уступает ему на время.
        if (String(msg.from?.id) === conn.ownerUserId) {
          await holdBusinessChat(conn.id, chatId)
          return
        }
        // Без права отвечать (или пока владелец ведёт чат) сообщение всё равно
        // сохраняется в переписку и CRM — только без автоответа.
        const quiet = !conn.canReply || (await isBusinessChatHeld(conn.id, chatId))
        await enqueue(
          {
            ...inboundFromMessage(msg, base),
            businessConnectionId: conn.id,
            ...(quiet ? { holdActive: true } : {}),
          },
          ctx.update.update_id,
        )
      })

      return webhookCallback(bot, "std/http", {
        secretToken: rec.webhookSecret,
      })(request)
    },
    { params: t.Object({ botId: t.String() }) },
  )
