import { db, schema } from "@replyra/db"
import { QUEUE, getQueue, telegramOutboundPayload } from "@replyra/queues"
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm"

/**
 * Дневная сводка владельцу в его чат с ботом (9:00 по Ташкенту).
 *
 * «За вчера: 23 диалога, 4 заказа, 2 оценки 👍» — владельцы магазинов читают
 * такие сводки каждый день, это удержание без рекламы. Воркспейсы без
 * подключённого уведомления и без активности за сутки молчат: пустые
 * «вчера: 0» рассылать — приучать к спаму от собственного бота.
 */

export type WorkspaceDigest = {
  workspaceId: string
  botId: string
  notifyChatId: string
  conversations: number
  orders: number
  likes: number
  dislikes: number
}

/** Сутки «вчера» по Ташкенту (UTC+5): сводка всегда про полный день. */
export function yesterdayBounds(now = new Date()): { from: Date; to: Date } {
  const tzOffsetMs = 5 * 60 * 60 * 1000
  const tashkentNow = new Date(now.getTime() + tzOffsetMs)
  const dayStart = Date.UTC(
    tashkentNow.getUTCFullYear(),
    tashkentNow.getUTCMonth(),
    tashkentNow.getUTCDate(),
  )
  const to = new Date(dayStart - tzOffsetMs)
  const from = new Date(to.getTime() - 24 * 60 * 60 * 1000)
  return { from, to }
}

/** Собрать сводки по всем воркспейсам с включёнными уведомлениями. */
export async function collectDigests(bounds = yesterdayBounds()): Promise<WorkspaceDigest[]> {
  const { from, to } = bounds

  // Боты с включёнными уведомлениями — единственный адрес доставки.
  const bots = await db
    .select({
      id: schema.telegramBots.id,
      workspaceId: schema.telegramBots.workspaceId,
      notifyChatId: schema.telegramBots.notifyChatId,
    })
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.status, "active"))
  const targets = bots.filter((b) => b.notifyChatId)
  if (targets.length === 0) return []

  const ids = targets.map((b) => b.workspaceId)

  const convRows = await db
    .select({ workspaceId: schema.conversations.workspaceId, n: sql<number>`count(*)::int` })
    .from(schema.conversations)
    .where(
      and(
        inArray(schema.conversations.workspaceId, ids),
        gte(schema.conversations.startedAt, from),
        lt(schema.conversations.startedAt, to),
      ),
    )
    .groupBy(schema.conversations.workspaceId)
  const convBy = new Map(convRows.map((r) => [r.workspaceId, r.n]))

  const orderRows = await db
    .select({ workspaceId: schema.orders.workspaceId, n: sql<number>`count(*)::int` })
    .from(schema.orders)
    .where(
      and(
        inArray(schema.orders.workspaceId, ids),
        gte(schema.orders.createdAt, from),
        lt(schema.orders.createdAt, to),
      ),
    )
    .groupBy(schema.orders.workspaceId)
  const orderBy = new Map(orderRows.map((r) => [r.workspaceId, r.n]))

  const csatRows = await db
    .select({
      workspaceId: schema.conversations.workspaceId,
      likes: sql<number>`count(*) filter (where ${schema.conversations.csat} = 1)::int`,
      dislikes: sql<number>`count(*) filter (where ${schema.conversations.csat} = -1)::int`,
    })
    .from(schema.conversations)
    .where(
      and(
        inArray(schema.conversations.workspaceId, ids),
        gte(schema.conversations.csatAt, from),
        lt(schema.conversations.csatAt, to),
      ),
    )
    .groupBy(schema.conversations.workspaceId)
  const csatBy = new Map(csatRows.map((r) => [r.workspaceId, r]))

  return targets
    .map((b) => ({
      workspaceId: b.workspaceId,
      botId: b.id,
      notifyChatId: b.notifyChatId as string,
      conversations: convBy.get(b.workspaceId) ?? 0,
      orders: orderBy.get(b.workspaceId) ?? 0,
      likes: csatBy.get(b.workspaceId)?.likes ?? 0,
      dislikes: csatBy.get(b.workspaceId)?.dislikes ?? 0,
    }))
    .filter((d) => d.conversations > 0 || d.orders > 0 || d.likes > 0 || d.dislikes > 0)
}

/** Текст сводки. Числа решают, фразы — нет. */
export function digestText(d: WorkspaceDigest): string {
  const parts: string[] = []
  if (d.conversations > 0) parts.push(`💬 диалогов: ${d.conversations}`)
  if (d.orders > 0) parts.push(`🛒 заказов: ${d.orders}`)
  if (d.likes + d.dislikes > 0) parts.push(`⭐ оценки: 👍 ${d.likes} / 👎 ${d.dislikes}`)
  return `Вчерашний день:\n${parts.join("\n")}`
}

/** Посчитать и поставить в очередь отправки. Возвращает (сводок отправлено). */
export async function sendDigests(bounds = yesterdayBounds()): Promise<number> {
  const digests = await collectDigests(bounds)
  for (const d of digests) {
    const payload = telegramOutboundPayload.parse({
      botId: d.botId,
      chatId: d.notifyChatId,
      conversationId: "digest",
      text: digestText(d),
    })
    // conversationId "digest": это служебное сообщение, а не переписка.
    await getQueue(QUEUE.telegramOutbound).add("digest", payload, {
      jobId: `digest:${d.workspaceId}:${d.notifyChatId}`,
    })
  }
  return digests.length
}
