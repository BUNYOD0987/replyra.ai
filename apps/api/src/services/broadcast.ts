import { createHash } from "node:crypto"
import { db, schema } from "@replyra/db"
import { QUEUE, getQueue, telegramOutboundPayload } from "@replyra/queues"
import { and, desc, eq, isNotNull, ne, or } from "drizzle-orm"

/**
 * Рассылка всем клиентам магазина из Telegram.
 *
 * Самая частая просьба владельца: «объяви о поступлении тем, кто писал».
 * Пишем через тот же outbound-воркер, что отвечает оператор — с его
 * rate-limit на 429 и идемпотентностью. Только боты: MTProto-аккаунт
 * не для рекламы (риск бана), бизнес-подключение — позже.
 *
 * Кому: всем диалогам канала telegram с известным chat id, без дублей по
 * chat id (последний диалог побеждает). Включая закрытые — о распродаже
 * владелец хочет сказать и тем, кто давно заходил.
 */

export type BroadcastTarget = {
  conversationId: string
  botId: string
  chatId: string
}

/** Активный бот воркспейса, привязанный к агенту диалога (или любой активный). */
async function resolveBot(workspaceId: string, agentId: string): Promise<string | null> {
  const [bound] = await db
    .select({ id: schema.telegramBots.id })
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.workspaceId, workspaceId),
        eq(schema.telegramBots.agentId, agentId),
        eq(schema.telegramBots.status, "active"),
      ),
    )
    .limit(1)
  if (bound) return bound.id
  const [any] = await db
    .select({ id: schema.telegramBots.id })
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.workspaceId, workspaceId),
        eq(schema.telegramBots.status, "active"),
      ),
    )
    .limit(1)
  return any?.id ?? null
}

/** Сколько клиентов реально получит рассылку (для превью перед отправкой). */
export async function countBroadcastTargets(workspaceId: string): Promise<number> {
  const rows = await db
    .selectDistinct({ chatId: schema.conversations.externalChatId })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        eq(schema.conversations.channel, "telegram"),
        isNotNull(schema.conversations.externalChatId),
        ne(schema.conversations.externalChatId, ""),
      ),
    )
  return rows.length
}

/**
 * Отправить текст всем клиентам. Возвращает (сколько поставили в очередь,
 * сколько пропущено — нет бота или нет chat id). Дубли по chat id не
 * отправляются дважды.
 */
export async function sendBroadcast(
  workspaceId: string,
  text: string,
): Promise<{ sent: number; skipped: number }> {
  const convs = await db
    .select({
      id: schema.conversations.id,
      agentId: schema.conversations.agentId,
      externalChatId: schema.conversations.externalChatId,
    })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        eq(schema.conversations.channel, "telegram"),
        isNotNull(schema.conversations.externalChatId),
        ne(schema.conversations.externalChatId, ""),
        or(eq(schema.conversations.carrier, "bot"), eq(schema.conversations.carrier, "")),
      ),
    )
    .orderBy(desc(schema.conversations.lastMessageAt))

  let sent = 0
  let skipped = 0
  const seenChats = new Set<string>()
  const botCache = new Map<string, string | null>()
  const hash = createHash("sha1").update(text).digest("hex").slice(0, 12)

  for (const conv of convs) {
    const chatId = conv.externalChatId
    if (!chatId || seenChats.has(chatId)) continue
    seenChats.add(chatId)

    let botId = botCache.get(conv.agentId)
    if (botId === undefined) {
      botId = await resolveBot(workspaceId, conv.agentId)
      botCache.set(conv.agentId, botId)
    }
    if (!botId) {
      skipped++
      continue
    }

    const payload = telegramOutboundPayload.parse({
      botId,
      conversationId: conv.id,
      chatId,
      text,
    })
    // jobId — дедуп на ретраи самой очереди и на повторный клик «отправить».
    await getQueue(QUEUE.telegramOutbound).add("operator", payload, {
      jobId: `bc:${hash}:${conv.id}`,
    })
    sent++
  }
  return { sent, skipped }
}
