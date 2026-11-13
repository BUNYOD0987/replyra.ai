import { db, schema } from "@replyra/db"
import { QUEUE, type TelegramInboundPayload, getQueue, telegramHoldKey } from "@replyra/queues"
import { decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import type { TelegramClient } from "telegram"
import { connection } from "../redis"

/**
 * The owner's PERSONAL Telegram account as a channel.
 *
 * A @BotFather bot is a separate identity: customers must find it, start it,
 * and know it is a bot. Here businesses sell from the number their customers
 * already write to, so the agent has to answer *as that number*. Telegram
 * offers no webhook for a user account — only a persistent MTProto connection —
 * which is why this lives in the queue worker (a long-lived Node process) and
 * not in the API (request-scoped, and Bun trips over GramJS's native deps).
 *
 * Everything below is written for the fact that this session can read the
 * owner's entire private life:
 *
 * - Only PRIVATE incoming messages from human users are ever read. Groups,
 *   channels and other bots are dropped before anything is stored.
 * - People in the owner's contact list are dropped the same way unless the
 *   owner switched "reply to contacts" on: family and friends are not leads.
 * - When the owner types in a chat themselves, the agent goes silent there for
 *   HOLD_TTL_SECONDS. Two answers to one customer — one human, one machine —
 *   is worse than none, and a person taking over must simply win.
 * - Session strings and message text never reach a log line, including error
 *   paths. Errors are reduced to Telegram's own error code.
 * - A session the owner kills from Settings → Devices must stop the loop, not
 *   restart it. Telegram answers AUTH_KEY_UNREGISTERED forever; retrying that
 *   is how an integration gets an account banned.
 */

const API_ID = Number(process.env.TELEGRAM_API_ID ?? 0)
const API_HASH = process.env.TELEGRAM_API_HASH ?? ""

export function isUserbotConfigured(): boolean {
  return API_ID > 0 && API_HASH.length > 0
}

/** Re-read the account list this often, so a connect made on another instance
 *  is picked up even if its pub/sub notification was missed. */
const SYNC_INTERVAL_MS = 30_000
/** Pub/sub channel the API publishes to on connect/disconnect for instant pickup. */
export const ACCOUNTS_EVENT_CHANNEL = "replyra:tg-accounts"

/** How long the agent stays quiet in a chat after the owner typed in it. */
const HOLD_TTL_SECONDS = 30 * 60
const holdKey = (accountId: string, chatId: string) =>
  telegramHoldKey({ accountId, chatId }) as string

/**
 * Peers are addressed by (id, access_hash) — the hash is not global, it is
 * issued to *this* session. GramJS keeps it in an in-memory cache that a
 * StringSession does not carry across restarts, so a reply to a chat last seen
 * before a redeploy would fail with "Could not find the input entity".
 * Capturing the hash on the way in and keeping it in Redis makes delivery
 * survive restarts.
 */
const PEER_TTL_SECONDS = 60 * 60 * 24 * 60
const peerKey = (accountId: string, chatId: string) => `tg:peer:${accountId}:${chatId}`

/**
 * Докат пропущенного за время, пока воркер лежал.
 *
 * У бота Telegram копит апдейты и отдаёт их вебхуком после возвращения. У
 * личного аккаунта такого нет: MTProto шлёт события только в живой сокет, а
 * состояние апдейтов (pts/date) живёт в памяти клиента и в session-строку не
 * попадает. Значит каждый деплой и каждый рестарт — это дыра: клиент написал,
 * пока контейнер поднимался, и его сообщение не увидел никто. Для бизнеса,
 * который продаёт с личного номера, это молча потерянный заказ.
 *
 * Поэтому после подключения мы сами перечитываем личные диалоги и добираем
 * входящие новее отметки. Отметка двигается на каждом обработанном сообщении,
 * так что короткий рестарт добирает ровно пропуск.
 */
const CATCHUP_TTL_SECONDS = 60 * 60 * 24 * 60
const catchupKey = (accountId: string) => `tg:catchup:${accountId}`
/** Глубже суток не добираем: отвечать на вчерашнее поздно и неуместно. */
const CATCHUP_MAX_AGE_SECONDS = 24 * 60 * 60
const CATCHUP_DIALOGS = 50
const CATCHUP_PER_DIALOG = 20

/**
 * С какой секунды добирать. null — не добирать вообще.
 *
 * Первое подключение (отметки нет) обязано вернуть null: иначе агент при
 * подключении номера разом ответил бы на все переписки за сутки — включая те,
 * на которые владелец давно ответил сам.
 */
export function catchUpSince(rawMarker: string | null, nowSec: number): number | null {
  if (rawMarker === null) return null
  const marker = Number(rawMarker)
  if (!Number.isFinite(marker) || marker <= 0) return null
  return Math.max(marker, nowSec - CATCHUP_MAX_AGE_SECONDS)
}

type Session = {
  client: TelegramClient
  workspaceId: string
  agentId: string | null
  /** Отвечать ли тем, кто у владельца в контактах. По умолчанию — нет. */
  replyToContacts: boolean
}

const sessions = new Map<string, Session>()
let syncTimer: ReturnType<typeof setInterval> | null = null
let subscriber: ReturnType<typeof connection.duplicate> | null = null
let stopping = false
/** Set during shutdown: stop taking NEW messages while replies still drain. */
let intakePaused = false

/* ── GramJS, imported lazily ─────────────────────────────────────
   Its `websocket` dependency pulls optional native modules whose mere
   resolution has crashed processes at boot. No account connected → nothing
   here is paid for. */
async function gramjs() {
  const [{ Api, TelegramClient }, { StringSession }, { NewMessage }, bigInt] = await Promise.all([
    import("telegram"),
    import("telegram/sessions"),
    import("telegram/events"),
    import("big-integer"),
  ])
  return { Api, TelegramClient, StringSession, NewMessage, bigInt: bigInt.default }
}

/** Telegram's own error strings only — never the raw error, which can quote
 *  session material or message text. */
function errCode(e: unknown): string {
  const msg = e instanceof Error ? e.message : ""
  const known = [
    "AUTH_KEY_UNREGISTERED",
    "SESSION_REVOKED",
    "SESSION_EXPIRED",
    "USER_DEACTIVATED",
    "USER_DEACTIVATED_BAN",
    "AUTH_KEY_DUPLICATED",
    "PHONE_NUMBER_BANNED",
  ]
  for (const k of known) if (msg.includes(k)) return k
  // То же самое в воркере: секунды приезжают полем seconds у FloodWaitError,
  // а регексп по FLOOD_WAIT_N не находил ничего — и повторные попытки
  // подключения били в уже разозлённый Telegram вместо того, чтобы подождать.
  const seconds = (e as { seconds?: unknown }).seconds
  if (typeof seconds === "number") return `FLOOD_WAIT_${seconds}`
  const flood = msg.match(/FLOOD_WAIT_(\d+)/) ?? msg.match(/A wait of (\d+) seconds/i)
  if (flood) return `FLOOD_WAIT_${flood[1]}`
  return "connect_failed"
}

/** Errors that mean the session is gone for good — stop, never retry. */
function isTerminal(code: string): boolean {
  return code !== "connect_failed" && !code.startsWith("FLOOD_WAIT")
}

async function markAccount(accountId: string, status: string, lastError: string | null) {
  await db
    .update(schema.telegramAccounts)
    .set({ status, lastError })
    .where(eq(schema.telegramAccounts.id, accountId))
}

/* ── Inbound ─────────────────────────────────────────────────── */

/** Name the attachment on a non-text message — same vocabulary the bot channel
 *  uses, so one fallback reply serves both carriers. */
function mediaKindOf(media: unknown): string {
  const cls = (media as { className?: string } | null)?.className ?? ""
  if (cls.includes("Photo")) return "photo"
  if (cls.includes("Document")) return "document"
  if (cls.includes("Geo")) return "location"
  if (cls.includes("Contact")) return "contact"
  if (cls.includes("Poll")) return "poll"
  if (cls.includes("WebPage")) return "" // link preview on a text message — not an attachment
  return "unknown"
}

async function handleIncoming(accountId: string, session: Session, event: unknown) {
  const e = event as {
    isPrivate?: boolean
    message?: {
      id?: number
      date?: number
      message?: string
      media?: unknown
      groupedId?: { toString(): string }
      out?: boolean
      senderId?: { toString(): string }
      getSender?: () => Promise<unknown>
    }
  }
  const msg = e.message
  if (!msg || msg.out) return
  // Shutting down: the queues are closing, so enqueuing here would drop the
  // message. Telegram redelivers on reconnect, so declining to read it now
  // loses nothing — accepting it would.
  if (intakePaused) return
  // Private one-to-one only. A group the owner happens to be in is not a
  // customer conversation, and answering there would be a public accident.
  if (!e.isPrivate) return
  if (!session.agentId) return // no agent bound — nothing to answer with

  const chatId = msg.senderId?.toString()
  if (!chatId) return

  // Never answer another bot: two automations talking to each other is an
  // infinite loop that bills the owner for both sides.
  let contactName: string | undefined
  try {
    const sender = (await msg.getSender?.()) as {
      bot?: boolean
      contact?: boolean
      firstName?: string
      accessHash?: { toString(): string }
    } | null
    if (sender?.bot) return
    // Человек из контактов владельца — мама, друг, коллега. Его сообщение не
    // читаем вовсе: ни очереди, ни «Диалогов», ни модели. Владелец может
    // разрешить ответы контактам в кабинете — у магазина постоянные
    // покупатели бывают сохранены в записной книжке.
    if (sender?.contact && !session.replyToContacts) return
    contactName = sender?.firstName ?? undefined
    const hash = sender?.accessHash?.toString()
    if (hash) await connection.set(peerKey(accountId, chatId), hash, "EX", PEER_TTL_SECONDS)
  } catch {
    // Sender lookup is best-effort; a missing name must not drop the message.
  }

  // Владелец сейчас ведёт этот чат сам. Раньше сообщение здесь просто
  // выбрасывалось — до единственного места, где оно вообще попадает в систему.
  // То есть пока человек отвечал руками, переписка клиента не сохранялась
  // нигде: ни в «Диалогах», ни в CRM. Открыв чат позже, владелец видел свои
  // ответы без вопросов, на которые отвечал.
  //
  // Теперь помечаем сообщение как пришедшее во время перехвата: воркер
  // сохранит его в транскрипт и заведёт лид, но автоответ не отправит — та же
  // ветка, что и для conv.status === "handoff".
  const holdActive = Boolean(await connection.get(holdKey(accountId, chatId)))

  const text = msg.message ?? ""
  const mediaKind = msg.media ? mediaKindOf(msg.media) : ""
  if (!text && !mediaKind) return

  const payload: TelegramInboundPayload = {
    accountId,
    workspaceId: session.workspaceId,
    agentId: session.agentId,
    chatId,
    text,
    contactName,
    ...(text ? { kind: "text" as const } : { kind: "unsupported" as const, mediaKind }),
    ...(holdActive ? { holdActive: true } : {}),
    // Часть альбома: воркер соберёт альбом и ответит на него один раз.
    ...(msg.groupedId ? { mediaGroupId: msg.groupedId.toString(), messageId: msg.id } : {}),
  }

  // Deterministic id per (account, message): MTProto redelivers on reconnect,
  // and BullMQ drops the duplicate add, so a redelivery cannot produce a second
  // reply or a second billed message. Three colon-separated segments — BullMQ
  // rejects other shapes.
  await getQueue(QUEUE.telegramInbound).add("inbound", payload, {
    jobId: `tga:${accountId}:${msg.id ?? 0}`,
  })

  // Отметка «досюда разобрано» — по ней докат после рестарта знает, откуда
  // начинать, и не переспрашивает то, на что уже ответили.
  const at = msg.date ?? Math.floor(Date.now() / 1000)
  await connection.set(catchupKey(accountId), String(at), "EX", CATCHUP_TTL_SECONDS).catch(() => {})
}

/** Забрать входящие, пришедшие пока воркер был недоступен. Best-effort. */
async function catchUpAccount(accountId: string, session: Session): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000)
  const raw = await connection.get(catchupKey(accountId)).catch(() => null)
  const since = catchUpSince(raw, nowSec)
  if (since === null) {
    // Первое подключение: фиксируем точку отсчёта и ничего не разгребаем.
    await connection
      .set(catchupKey(accountId), String(nowSec), "EX", CATCHUP_TTL_SECONDS)
      .catch(() => {})
    return
  }

  const dialogs = await session.client.getDialogs({ limit: CATCHUP_DIALOGS })
  let processed = 0
  for (const d of dialogs) {
    if (!d.isUser) continue
    const last = d.message as { date?: number; out?: boolean } | undefined
    if (!last || (last.date ?? 0) <= since) continue
    // Последним писал владелец — значит он уже ответил сам. Догонять здесь
    // нечего, а поздний автоответ поверх живого диалога только навредит.
    if (last.out) continue

    const messages = await session.client.getMessages(d.entity, { limit: CATCHUP_PER_DIALOG })
    for (const m of [...messages].reverse()) {
      const at = (m as { date?: number }).date ?? 0
      if (at <= since) continue
      await handleIncoming(accountId, session, { isPrivate: true, message: m })
      processed++
    }
  }
  if (processed > 0) console.log("[userbot] докат:", processed, "сообщений, account", accountId)
}

/** The owner typed in a chat themselves → the agent yields it to them. */
async function handleOutgoing(accountId: string, event: unknown) {
  const e = event as {
    isPrivate?: boolean
    message?: { peerId?: { userId?: { toString(): string } } }
  }
  if (!e.isPrivate) return
  const chatId = e.message?.peerId?.userId?.toString()
  if (!chatId) return
  await connection.set(holdKey(accountId, chatId), "1", "EX", HOLD_TTL_SECONDS)
}

/* ── Connection lifecycle ────────────────────────────────────── */

async function connectAccount(row: typeof schema.telegramAccounts.$inferSelect): Promise<void> {
  const { TelegramClient, StringSession, NewMessage } = await gramjs()
  const client = new TelegramClient(
    new StringSession(decryptSecret(row.sessionEncrypted)),
    API_ID,
    API_HASH,
    {
      connectionRetries: 5,
      autoReconnect: true,
      retryDelay: 2000,
      // Shown to the owner under Settings → Devices. A session they did not
      // expect must be identifiable, not a mystery "CPython 3.12".
      deviceModel: "Replyra",
      appVersion: "1.0",
    },
  )

  try {
    await client.connect()
    // connect() succeeds on a dead session; only a call proves authorisation.
    const me = await client.getMe()
    if (!me) throw new Error("AUTH_KEY_UNREGISTERED")
  } catch (e) {
    const code = errCode(e)
    await client.disconnect().catch(() => {})
    if (isTerminal(code)) {
      await markAccount(row.id, code === "connect_failed" ? "error" : "revoked", code)
      console.error("[userbot] account", row.id, "session unusable:", code)
      return
    }
    console.error("[userbot] account", row.id, "connect failed:", code)
    return // transient — the next sync tick retries
  }

  const session: Session = {
    client,
    workspaceId: row.workspaceId,
    agentId: row.agentId,
    replyToContacts: row.replyToContacts,
  }
  client.addEventHandler(
    (ev: unknown) =>
      handleIncoming(row.id, session, ev).catch((e) =>
        console.error("[userbot] inbound failed for account", row.id, errCode(e)),
      ),
    new NewMessage({ incoming: true }),
  )
  client.addEventHandler(
    (ev: unknown) =>
      handleOutgoing(row.id, ev).catch(() => {
        /* hold is an optimisation; losing one must not break delivery */
      }),
    new NewMessage({ outgoing: true }),
  )

  sessions.set(row.id, session)
  if (row.status !== "active" || row.lastError) await markAccount(row.id, "active", null)
  console.log("[userbot] listening on account", row.id)

  // После того как живой поток уже подключён: сообщение, пришедшее прямо
  // сейчас, поймает обработчик, а докат добавит пропущенное. Пересечение
  // безвредно — jobId детерминирован по (аккаунт, id сообщения).
  await catchUpAccount(row.id, session).catch((e) =>
    console.error("[userbot] докат не удался, account", row.id, errCode(e)),
  )
}

async function disconnectAccount(accountId: string): Promise<void> {
  const s = sessions.get(accountId)
  if (!s) return
  sessions.delete(accountId)
  await s.client.disconnect().catch(() => {})
}

/**
 * Reconcile connected clients with the accounts the database says should be
 * live. Idempotent by construction: it is safe to run on a timer, on a pub/sub
 * event, and at boot, in any order.
 */
export async function syncUserbots(): Promise<void> {
  if (stopping || !isUserbotConfigured()) return

  const rows = await db
    .select()
    .from(schema.telegramAccounts)
    .where(eq(schema.telegramAccounts.status, "active"))

  const wanted = new Map(rows.map((r) => [r.id, r]))

  for (const id of [...sessions.keys()]) {
    const row = wanted.get(id)
    if (!row) {
      await disconnectAccount(id)
      continue
    }
    // The agent binding can change without the connection changing.
    const s = sessions.get(id)
    if (s) {
      s.agentId = row.agentId
      s.workspaceId = row.workspaceId
      // Переключатель «отвечать контактам» меняется в кабинете без переподключения.
      s.replyToContacts = row.replyToContacts

      // Наличие ключа в Map не значит, что соединение живо. MTProto — это
      //долгоживущий сокет: после обрыва сети, отзыва сессии из Telegram →
      // Устройства или падения DC клиент остаётся в Map, но не получает
      // ничего. Канал молча умирал до перезапуска воркера, а карточка
      // показывала «active». Рвём мёртвую — следующая итерация поднимет её
      // заново.
      if (!s.client.connected) {
        console.warn(`[userbot] соединение потеряно — переподключаю. account=${id}`)
        await disconnectAccount(id)
      }
    }
  }

  for (const row of rows) {
    if (sessions.has(row.id)) continue
    await connectAccount(row).catch((e) =>
      console.error("[userbot] account", row.id, "start failed:", errCode(e)),
    )
  }
}

export async function startUserbots(): Promise<void> {
  if (!isUserbotConfigured()) {
    console.log("[userbot] TELEGRAM_API_ID/HASH not set — personal accounts disabled")
    return
  }
  await syncUserbots()
  syncTimer = setInterval(() => {
    syncUserbots().catch((e) => console.error("[userbot] sync failed:", errCode(e)))
  }, SYNC_INTERVAL_MS)

  // A dedicated connection: a subscribed ioredis client refuses ordinary
  // commands, and `connection` is busy serving BullMQ.
  subscriber = connection.duplicate()
  await subscriber.subscribe(ACCOUNTS_EVENT_CHANNEL).catch(() => {})
  subscriber.on("message", () => {
    syncUserbots().catch((e) => console.error("[userbot] sync failed:", errCode(e)))
  })
}

/**
 * Phase one of shutdown: stop reading new messages, keep the connections open.
 *
 * Dropping the MTProto sockets before the outbound worker had drained sent
 * every in-flight reply down the cold path — a throwaway client opened during
 * shutdown, likely to time out and fail the job. So the customer's last answer
 * was the one most likely to be lost. Intake stops first; the sockets stay up
 * until the replies are out.
 */
export function pauseUserbotIntake(): void {
  intakePaused = true
  if (syncTimer) clearInterval(syncTimer)
  syncTimer = null
}

export async function stopUserbots(): Promise<void> {
  stopping = true
  intakePaused = true
  if (syncTimer) clearInterval(syncTimer)
  syncTimer = null
  if (subscriber) {
    await subscriber.quit().catch(() => {})
    subscriber = null
  }
  await Promise.all([...sessions.keys()].map((id) => disconnectAccount(id)))
}

/* ── Outbound ────────────────────────────────────────────────── */

/**
 * Send as the connected account. Used by the telegram-outbound worker, which
 * runs in this same process — the live client is reused when present, and a
 * throwaway one is opened only when it is not (a reply resuming after a
 * restart, before the sync tick has reconnected).
 */
export async function sendAsAccount(
  accountId: string,
  chatId: string,
  text: string,
): Promise<void> {
  if (!isUserbotConfigured()) throw new Error("userbot_not_configured")

  const live = sessions.get(accountId)
  if (live) {
    await live.client.sendMessage(await inputPeer(accountId, chatId, live.client), {
      message: text,
    })
    return
  }

  const [row] = await db
    .select()
    .from(schema.telegramAccounts)
    .where(eq(schema.telegramAccounts.id, accountId))
    .limit(1)
  if (!row || row.status !== "active") throw new Error("account_inactive")

  const { TelegramClient, StringSession } = await gramjs()
  const client = new TelegramClient(
    new StringSession(decryptSecret(row.sessionEncrypted)),
    API_ID,
    API_HASH,
    { connectionRetries: 3, deviceModel: "Replyra", appVersion: "1.0" },
  )
  try {
    await client.connect()
    await client.sendMessage(await inputPeer(accountId, chatId, client), { message: text })
  } catch (e) {
    const code = errCode(e)
    if (isTerminal(code)) await markAccount(accountId, "revoked", code)
    throw new Error(code)
  } finally {
    await client.disconnect().catch(() => {})
  }
}

/**
 * Address the peer explicitly when the access hash is known, so delivery does
 * not depend on an in-memory entity cache the session string cannot carry.
 * Falls back to the raw id, which works while the cache is warm.
 */
async function inputPeer(accountId: string, chatId: string, client: TelegramClient) {
  const hash = await connection.get(peerKey(accountId, chatId)).catch(() => null)
  if (!hash) return chatId
  const { Api, bigInt } = await gramjs()
  try {
    return new Api.InputPeerUser({ userId: bigInt(chatId), accessHash: bigInt(hash) })
  } catch {
    return chatId
  }
}

/** Test seam: the worker's account branch is exercised without a real client. */
export const __testing = {
  sessions,
  holdKey,
  peerKey,
  catchupKey,
  mediaKindOf,
  errCode,
  isTerminal,
  handleIncoming,
}
