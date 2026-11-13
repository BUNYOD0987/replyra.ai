import { db, schema } from "@replyra/db"
import { and, count, desc, eq, isNull, sql } from "drizzle-orm"
import { listConversations } from "./conversations"
import { checkQuota } from "./quota"
import {
  type StockHealthState,
  type StockProvider,
  getStockConnections,
  stockHealthState,
} from "./stock-monitor"

/**
 * Колокольчик кабинета: что прямо сейчас требует владельца.
 *
 * Это не лента событий с «прочитано / не прочитано», а сводка состояния:
 * пункт есть, пока дело не сделано, и исчезает сам, когда сделано. Лента
 * потребовала бы таблицы, отметок о прочтении и очень быстро превратилась бы
 * в список, который листают не глядя; а «3 диалога ждут ответа» нельзя
 * «прочитать и забыть» — на них можно только ответить.
 */

const PREVIEW = 3
/** С какой доли месячного лимита сообщений пора предупреждать. */
export const QUOTA_WARN_SHARE = 0.8

export type Attention = {
  /** Диалоги, переданные человеку, где человек ещё не ответил. */
  waiting: {
    count: number
    items: { id: string; name: string | null; channel: string; at: string }[]
  }
  /** Заказы, которые агент собрал, а владелец ещё не подтвердил. */
  orders: {
    count: number
    items: { id: string; customer: string | null; items: string; at: string }[]
  }
  /** Склад не отвечает агенту; null — всё в порядке или склад не подключён. */
  stock: { state: Extract<StockHealthState, "failing" | "broken">; provider: StockProvider } | null
  /** Источники базы знаний, которые не разобрались: агент их не видит. */
  knowledgeFailed: number
  /** Вопросы клиентов, на которые в базе знаний нет ответа. */
  gaps: number
  /** Месячный лимит сообщений на исходе; null — запас есть или лимита нет. */
  quota: { used: number; quota: number; percent: number } | null
  /**
   * Число на колокольчике: то, что нельзя откладывать. Пробелы базы знаний в
   * него не входят — это совет, а не срочное дело: с ними число не опускалось
   * бы до нуля никогда, и на него перестали бы смотреть.
   */
  urgent: number
}

/** То же правило, что в кабинете (apps/web: lib/waiting) — тест сверяет. */
export function waitsForHuman(c: { status: string; lastOperator: boolean }): boolean {
  return c.status === "handoff" && !c.lastOperator
}

/** Предупреждение о лимите: только когда лимит есть и израсходовано ≥ 80 %. */
export function quotaWarning(q: { used: number; quota: number }): Attention["quota"] {
  if (q.quota <= 0 || q.used < q.quota * QUOTA_WARN_SHARE) return null
  return {
    used: q.used,
    quota: q.quota,
    percent: Math.min(999, Math.round((q.used / q.quota) * 100)),
  }
}

/** Сколько срочного — см. Attention.urgent. */
export function urgentCount(a: Omit<Attention, "urgent">): number {
  return (
    a.waiting.count +
    a.orders.count +
    (a.stock ? 1 : 0) +
    (a.knowledgeFailed > 0 ? 1 : 0) +
    (a.quota ? 1 : 0)
  )
}

async function stockProblem(workspaceId: string): Promise<Attention["stock"]> {
  const connections = await getStockConnections(workspaceId)
  if (connections.length === 0) return null
  const rows = await db.execute(sql`
    select max(created_at) filter (where outcome <> 'error') as last_ok_at,
           max(created_at) filter (where outcome = 'error') as last_error_at
    from stock_lookups
    where workspace_id = ${workspaceId}
  `)
  const r = (rows as unknown as Record<string, unknown>[])[0] ?? {}
  const iso = (v: unknown) => (v ? new Date(v as string | Date).toISOString() : null)
  const state = stockHealthState({
    connections,
    lastOkAt: iso(r.last_ok_at),
    lastErrorAt: iso(r.last_error_at),
  })
  if (state !== "failing" && state !== "broken") return null
  const lead = connections.find((c) => c.status === "active") ?? connections[0]
  return { state, provider: lead.provider }
}

export async function getAttention(workspaceId: string): Promise<Attention> {
  const o = schema.orders
  const [conversations, orderRows, [orderCount], [failed], [gaps], quota, stock] =
    await Promise.all([
      // Тот же список и то же окно, что у бейджа «Диалоги» в меню: числа на
      // колокольчике и в меню обязаны совпадать.
      listConversations(workspaceId, 50),
      db
        .select({ id: o.id, customer: o.customerName, items: o.items, at: o.createdAt })
        .from(o)
        .where(and(eq(o.workspaceId, workspaceId), eq(o.status, "new")))
        .orderBy(desc(o.createdAt))
        .limit(PREVIEW),
      db
        .select({ n: count() })
        .from(o)
        .where(and(eq(o.workspaceId, workspaceId), eq(o.status, "new"))),
      db
        .select({ n: count() })
        .from(schema.knowledgeSources)
        .where(
          and(
            eq(schema.knowledgeSources.workspaceId, workspaceId),
            eq(schema.knowledgeSources.status, "error"),
          ),
        ),
      db
        .select({ n: count() })
        .from(schema.knowledgeGaps)
        .where(
          and(
            eq(schema.knowledgeGaps.workspaceId, workspaceId),
            isNull(schema.knowledgeGaps.resolvedAt),
          ),
        ),
      checkQuota(workspaceId),
      // Сбой чтения склада не должен гасить весь колокольчик.
      stockProblem(workspaceId).catch(() => null),
    ])

  const waiting = conversations.filter(waitsForHuman)
  const summary = {
    waiting: {
      count: waiting.length,
      items: waiting.slice(0, PREVIEW).map((c) => ({
        id: c.id,
        name: c.contactName,
        channel: c.channel,
        at: c.lastMessageAt,
      })),
    },
    orders: {
      count: orderCount?.n ?? 0,
      items: orderRows.map((r) => ({
        id: r.id,
        customer: r.customer,
        items: r.items.replace(/\s+/g, " ").trim().slice(0, 120),
        at: r.at.toISOString(),
      })),
    },
    stock,
    knowledgeFailed: failed?.n ?? 0,
    gaps: gaps?.n ?? 0,
    quota: quotaWarning(quota),
  }
  return { ...summary, urgent: urgentCount(summary) }
}
