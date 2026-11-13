import { db, schema } from "@replyra/db"
import { and, desc, eq, ilike, ne, or } from "drizzle-orm"

/**
 * Поиск по кабинету (⌘K): клиент по имени, агент, заказ, источник базы знаний.
 *
 * Ищем подстрокой без учёта регистра и только по коротким полям-названиям —
 * не по переписке: поиск по сообщениям потребовал бы индекса и отдельного
 * экрана результатов, а палитра нужна, чтобы за секунду перейти к известному.
 */

export const SEARCH_MIN = 2
export const SEARCH_MAX = 80
const PER_GROUP = 5

export type SearchResults = {
  agents: { id: string; name: string }[]
  conversations: { id: string; name: string | null; channel: string }[]
  orders: { id: string; customer: string | null; items: string }[]
  knowledge: { id: string; name: string }[]
}

const EMPTY: SearchResults = { agents: [], conversations: [], orders: [], knowledge: [] }

/**
 * Шаблон ILIKE из того, что набрал владелец. `%`, `_` и `\` экранируются:
 * иначе запрос «100%» находил бы всё подряд, а «_» — любой символ.
 * null — искать нечего (короче двух символов).
 */
export function searchPattern(raw: string): string | null {
  const q = raw.replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX)
  if (q.length < SEARCH_MIN) return null
  return `%${q.replace(/[\\%_]/g, "\\$&")}%`
}

export async function searchWorkspace(workspaceId: string, raw: string): Promise<SearchResults> {
  const pattern = searchPattern(raw)
  if (!pattern) return EMPTY

  const c = schema.conversations
  const o = schema.orders
  const k = schema.knowledgeSources
  const a = schema.agents
  const [agents, conversations, orders, knowledge] = await Promise.all([
    db
      .select({ id: a.id, name: a.name })
      .from(a)
      .where(and(eq(a.workspaceId, workspaceId), ilike(a.name, pattern)))
      .orderBy(desc(a.createdAt))
      .limit(PER_GROUP),
    db
      .select({ id: c.id, name: c.contactName, channel: c.channel })
      .from(c)
      .where(
        and(
          eq(c.workspaceId, workspaceId),
          // Песочница — проверки владельца: клиента с таким именем там нет.
          ne(c.channel, "web"),
          or(ilike(c.contactName, pattern), ilike(c.contactUsername, pattern)),
        ),
      )
      .orderBy(desc(c.lastMessageAt))
      .limit(PER_GROUP),
    db
      .select({ id: o.id, customer: o.customerName, items: o.items })
      .from(o)
      .where(
        and(
          eq(o.workspaceId, workspaceId),
          or(ilike(o.customerName, pattern), ilike(o.phone, pattern), ilike(o.items, pattern)),
        ),
      )
      .orderBy(desc(o.createdAt))
      .limit(PER_GROUP),
    db
      .select({ id: k.id, name: k.name })
      .from(k)
      .where(and(eq(k.workspaceId, workspaceId), ilike(k.name, pattern)))
      .orderBy(desc(k.createdAt))
      .limit(PER_GROUP),
  ])
  return {
    agents,
    conversations,
    orders: orders.map((r) => ({ ...r, items: r.items.replace(/\s+/g, " ").trim().slice(0, 120) })),
    knowledge,
  }
}
