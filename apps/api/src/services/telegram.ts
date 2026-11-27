import { db, schema } from "@replyra/db"
import type { TelegramBot } from "@replyra/db/schema"
import { makeNotifyStartPayload, notifyLinkSecret } from "@replyra/queues"
import { decryptSecret, encryptSecret, generateWebhookSecret } from "@replyra/shared"
import { and, eq, ne } from "drizzle-orm"
import { BOT_ALLOWED_UPDATES, listBusinessConnections } from "./telegram-business"

const API_PUBLIC_URL = process.env.API_PUBLIC_URL ?? "http://localhost:3002"

export class TelegramError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "TelegramError"
  }
}

/**
 * Validate the token via getMe, store it encrypted, and register the Telegram
 * webhook (with a secret token). Returns the created bot row.
 */
/**
 * Есть ли уже такой бот в этом воркспейсе — по username из getMe.
 *
 * Нужно, чтобы отличить новое подключение от переподключения: лимит каналов
 * должен считаться только для нового. Иначе на Free и Start с лимитом в один
 * канал переподключить СВОЕГО же бота (сменить агента, обновить токен после
 * /revoke) было невозможно — сервер отвечал «лимит исчерпан», хотя новых
 * каналов не добавляется.
 */
export async function findExistingBotByToken(
  workspaceId: string,
  token: string,
): Promise<TelegramBot | null> {
  const me = await fetch(`https://api.telegram.org/bot${token}/getMe`)
    .then((r) => r.json())
    .catch(() => ({ ok: false }))
  if (!me.ok) return null
  const [row] = await db
    .select()
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.workspaceId, workspaceId),
        eq(schema.telegramBots.botUsername, me.result.username),
      ),
    )
    .limit(1)
  return row ?? null
}

export async function connectBot(
  workspaceId: string,
  agentId: string | null,
  token: string,
): Promise<TelegramBot> {
  const me = await fetch(`https://api.telegram.org/bot${token}/getMe`)
    .then((r) => r.json())
    .catch(() => ({ ok: false }))
  if (!me.ok) throw new TelegramError("invalid_token")
  const username: string = me.result.username

  const webhookSecret = generateWebhookSecret()

  // Reconnecting the same bot reuses its row. Inserting unconditionally piles
  // up duplicate "active" rows for one bot, and only the last setWebhook wins —
  // so every earlier row points at a webhook Telegram no longer calls.
  const [existing] = await db
    .select()
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.workspaceId, workspaceId),
        eq(schema.telegramBots.botUsername, username),
      ),
    )
    .limit(1)

  const values = {
    workspaceId,
    agentId,
    botTokenEncrypted: encryptSecret(token),
    botUsername: username,
    webhookSecret,
    status: "active",
  }
  const [row] = existing
    ? await db
        .update(schema.telegramBots)
        .set(values)
        .where(eq(schema.telegramBots.id, existing.id))
        .returning()
    : await db.insert(schema.telegramBots).values(values).returning()

  // The webhook URL embeds row.id, so the row must exist before this call. If
  // registration fails the row is a lie — it would show as "active" in the UI
  // while Telegram delivers nothing — so undo it before surfacing the error.
  const url = `${API_PUBLIC_URL}/telegram/webhook/${row.id}`
  const set = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      secret_token: webhookSecret,
      allowed_updates: BOT_ALLOWED_UPDATES,
    }),
  })
    .then((r) => r.json())
    .catch(() => ({ ok: false }))
  if (!set.ok) {
    if (existing) {
      // Откатываем строку целиком, а не просто ставим status="error".
      //
      // Новый секрет записывался в БД ДО setWebhook. Если регистрация не
      // прошла (сеть, 5xx Telegram, временно недоступный API_PUBLIC_URL), у
      // Telegram оставался СТАРЫЙ секрет, а в базе лежал новый — и вебхук
      // начинал отбрасывать все входящие как чужие. То есть неудачная попытка
      // переподключения ломала бота, который до этого прекрасно работал.
      await db
        .update(schema.telegramBots)
        .set({
          agentId: existing.agentId,
          botTokenEncrypted: existing.botTokenEncrypted,
          webhookSecret: existing.webhookSecret,
          status: existing.status,
        })
        .where(eq(schema.telegramBots.id, row.id))
    } else {
      await db.delete(schema.telegramBots).where(eq(schema.telegramBots.id, row.id))
    }
    throw new TelegramError("setwebhook_failed")
  }

  // Кнопка меню бота — Mini App с кабинетом владельца: заказы и диалоги
  // прямо в Telegram (apps/web: /miniapp?bot=<id>, auth по подписанному
  // initData). Не критично для вебхука: не получилось — бот работает без
  // кнопки, владелец всегда откроет кабинет на сайте.
  const miniAppUrl = process.env.WEB_URL ?? API_PUBLIC_URL.replace("api.", "")
  await fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      menu_button: {
        type: "web_app",
        text: "Кабинет",
        web_app: { url: `${miniAppUrl.replace(/\/+$/, "")}/ru/miniapp?bot=${row.id}` },
      },
    }),
  }).catch(() => null)

  return row
}

/**
 * Bots of a workspace, as the UI is allowed to see them.
 *
 * Deliberately NOT `select()`. The row carries `botTokenEncrypted` and, worse,
 * `webhookSecret` in plaintext — and both used to travel to the browser on
 * every page load of the integrations screen. Whoever holds that secret can
 * forge unlimited "customer messages" into this workspace's agent: burning its
 * quota, poisoning transcripts, and triggering its workflow HTTP nodes. The
 * ciphertext leaking alongside it turns any future key compromise into
 * recoverable bot tokens sitting in browser caches and proxy logs.
 */
export type TelegramBotPublic = Pick<TelegramBot, "id" | "botUsername" | "agentId" | "status"> & {
  /** Владелец получает уведомления в этом боте. Сам id чата наружу не отдаём. */
  notifyEnabled: boolean
  /** Бизнес-аккаунты, к которым подключён бот (Telegram Business). */
  business: {
    ownerUsername: string | null
    ownerName: string | null
    canReply: boolean
    isEnabled: boolean
  }[]
}

export async function listBots(workspaceId: string): Promise<TelegramBotPublic[]> {
  const rows = await db
    .select({
      id: schema.telegramBots.id,
      botUsername: schema.telegramBots.botUsername,
      agentId: schema.telegramBots.agentId,
      status: schema.telegramBots.status,
      notifyChatId: schema.telegramBots.notifyChatId,
    })
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.workspaceId, workspaceId))
  const conns = await listBusinessConnections(rows.map((r) => r.id))
  return rows.map(({ notifyChatId, ...r }) => ({
    ...r,
    notifyEnabled: Boolean(notifyChatId),
    business: conns
      .filter((c) => c.botId === r.id)
      .map((c) => ({
        ownerUsername: c.ownerUsername,
        ownerName: c.ownerName,
        canReply: c.canReply,
        isEnabled: c.isEnabled,
      })),
  }))
}

/**
 * Ссылка «получать уведомления»: владелец открывает СВОЕГО бота и жмёт Start —
 * воркер проверяет подпись и запоминает его чат (см. @replyra/queues
 * owner-notify). null — бот не наш, без username или нет секрета подписи.
 */
export async function createNotifyLink(workspaceId: string, botId: string): Promise<string | null> {
  const secret = notifyLinkSecret()
  if (!secret) return null
  const [row] = await db
    .select({ id: schema.telegramBots.id, botUsername: schema.telegramBots.botUsername })
    .from(schema.telegramBots)
    .where(and(eq(schema.telegramBots.id, botId), eq(schema.telegramBots.workspaceId, workspaceId)))
    .limit(1)
  if (!row?.botUsername) return null
  return `https://t.me/${row.botUsername}?start=${makeNotifyStartPayload(row.id, secret)}`
}

export async function disableNotify(workspaceId: string, botId: string): Promise<void> {
  await db
    .update(schema.telegramBots)
    .set({ notifyChatId: null })
    .where(and(eq(schema.telegramBots.id, botId), eq(schema.telegramBots.workspaceId, workspaceId)))
}

export async function getBotRecord(botId: string): Promise<TelegramBot | null> {
  const rows = await db
    .select()
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.id, botId))
    .limit(1)
  return rows[0] ?? null
}

export async function deleteBot(workspaceId: string, botId: string): Promise<void> {
  const [row] = await db
    .select()
    .from(schema.telegramBots)
    .where(and(eq(schema.telegramBots.id, botId), eq(schema.telegramBots.workspaceId, workspaceId)))
    .limit(1)
  if (!row) return
  const token = decryptSecret(row.botTokenEncrypted)
  // Best-effort: webhook removal must not block bot deletion, but a silent
  // failure leaves Telegram POSTing to a dangling webhook URL — record it.
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/deleteWebhook`)
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean
      error_code?: number
      description?: string
    } | null
    if (!res.ok || !body?.ok) {
      // Never log the raw body/error — the bot token is in the request URL and
      // can surface in error objects. Log only Telegram's own status fields.
      console.error(
        "[telegram] deleteWebhook failed for bot",
        botId,
        res.status,
        body?.error_code ?? null,
        body?.description ?? null,
      )
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message.split(token).join("[REDACTED]") : "unknown error"
    console.error(
      "[telegram] deleteWebhook failed for bot",
      botId,
      err instanceof Error ? err.name : "unknown",
      message,
    )
  }
  await db
    .delete(schema.telegramBots)
    .where(and(eq(schema.telegramBots.id, botId), eq(schema.telegramBots.workspaceId, workspaceId)))
}

/**
 * Пометить бота как оставшегося без агента.
 *
 * Статус — единственное, что видит владелец в кабинете; пока он оставался
 * "active", сломанный канал выглядел рабочим. Пишем только при реальной смене,
 * чтобы не трогать строку на каждом входящем апдейте.
 */
export async function markBotNoAgent(botId: string): Promise<void> {
  await db
    .update(schema.telegramBots)
    .set({ status: "no_agent" })
    .where(and(eq(schema.telegramBots.id, botId), ne(schema.telegramBots.status, "no_agent")))
}
