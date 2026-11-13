import { db, schema } from "@replyra/db"
import type { TelegramBusinessConnection } from "@replyra/db/schema"
import { producerConnection, telegramHoldKey } from "@replyra/queues"
import { decryptSecret } from "@replyra/shared"
import { and, desc, eq, inArray } from "drizzle-orm"
import type { BusinessConnection } from "grammy/types"

/**
 * Telegram Business: бот отвечает клиентам в обычном аккаунте магазина.
 *
 * Владелец (с Telegram Premium) добавляет нашего бота в «Настройки → Telegram
 * для бизнеса → Чат-боты». Telegram присылает апдейт `business_connection`, а
 * дальше каждое сообщение клиента — апдейтом `business_message` с id этого
 * подключения. Ответ уходит sendMessage(business_connection_id) — от имени
 * владельца, клиент видит его в том же чате, куда писал.
 */

const API_PUBLIC_URL = process.env.API_PUBLIC_URL ?? "http://localhost:3002"

/** Апдейты, на которые подписан вебхук бота. Бизнес-типы приходят, только если
 *  перечислены явно — по умолчанию Telegram их не шлёт. */
export const BOT_ALLOWED_UPDATES = ["message", "business_connection", "business_message"]

/** Сколько бот молчит в бизнес-чате после того, как владелец написал сам —
 *  столько же, сколько для личного аккаунта (telegram-userbot HOLD_TTL). */
export const BUSINESS_HOLD_TTL_SECONDS = 30 * 60
const holdKey = (connectionId: string, chatId: string) =>
  telegramHoldKey({ businessConnectionId: connectionId, chatId }) as string

export async function saveBusinessConnection(
  bot: { id: string; workspaceId: string },
  c: BusinessConnection,
): Promise<void> {
  const values = {
    botId: bot.id,
    workspaceId: bot.workspaceId,
    ownerUserId: String(c.user.id),
    ownerUsername: c.user.username ?? null,
    ownerName: [c.user.first_name, c.user.last_name].filter(Boolean).join(" ") || null,
    canReply: Boolean(c.rights?.can_reply),
    isEnabled: c.is_enabled,
    updatedAt: new Date(),
  }
  await db
    .insert(schema.telegramBusinessConnections)
    .values({ id: c.id, ...values })
    .onConflictDoUpdate({ target: schema.telegramBusinessConnections.id, set: values })
}

/** Подключение этого бота. Чужой id (другого бота) — как отсутствующий. */
export async function getBusinessConnection(
  connectionId: string,
  botId: string,
): Promise<TelegramBusinessConnection | null> {
  const [row] = await db
    .select()
    .from(schema.telegramBusinessConnections)
    .where(
      and(
        eq(schema.telegramBusinessConnections.id, connectionId),
        eq(schema.telegramBusinessConnections.botId, botId),
      ),
    )
    .limit(1)
  return row ?? null
}

/** Действующее подключение бота — для ответа оператора из кабинета. */
export async function activeBusinessConnection(
  botId: string,
): Promise<TelegramBusinessConnection | null> {
  const [row] = await db
    .select()
    .from(schema.telegramBusinessConnections)
    .where(
      and(
        eq(schema.telegramBusinessConnections.botId, botId),
        eq(schema.telegramBusinessConnections.isEnabled, true),
      ),
    )
    .orderBy(desc(schema.telegramBusinessConnections.updatedAt))
    .limit(1)
  return row ?? null
}

export async function listBusinessConnections(
  botIds: string[],
): Promise<TelegramBusinessConnection[]> {
  if (botIds.length === 0) return []
  return db
    .select()
    .from(schema.telegramBusinessConnections)
    .where(inArray(schema.telegramBusinessConnections.botId, botIds))
    .orderBy(desc(schema.telegramBusinessConnections.updatedAt))
}

/** Владелец сам ответил клиенту — бот уступает ему этот чат. */
export async function holdBusinessChat(connectionId: string, chatId: string): Promise<void> {
  await producerConnection.set(holdKey(connectionId, chatId), "1", "EX", BUSINESS_HOLD_TTL_SECONDS)
}

export async function isBusinessChatHeld(connectionId: string, chatId: string): Promise<boolean> {
  return Boolean(await producerConnection.get(holdKey(connectionId, chatId)))
}

/**
 * Подписать уже подключённого бота на бизнес-апдейты. Боты, подключённые до
 * этой функции, получали только `message` — setWebhook с прежним секретом
 * добавляет новые типы, ничего не ломая в обычных чатах бота.
 */
export async function enableBusinessUpdates(
  workspaceId: string,
  botId: string,
): Promise<"ok" | "not_found" | "failed"> {
  const [row] = await db
    .select()
    .from(schema.telegramBots)
    .where(and(eq(schema.telegramBots.id, botId), eq(schema.telegramBots.workspaceId, workspaceId)))
    .limit(1)
  if (!row) return "not_found"
  const token = decryptSecret(row.botTokenEncrypted)
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: `${API_PUBLIC_URL}/telegram/webhook/${row.id}`,
      secret_token: row.webhookSecret,
      allowed_updates: BOT_ALLOWED_UPDATES,
    }),
  })
    .then((r) => r.json())
    .catch(() => ({ ok: false }))
  return res.ok ? "ok" : "failed"
}
