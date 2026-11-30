import { db, schema } from "@replyra/db"
import { and, count, desc, eq, gte, inArray, ne, sql } from "drizzle-orm"

/**
 * The inbox: every conversation the workspace has had, newest first, each with
 * the last thing said in it.
 *
 * The preview is fetched with one grouped query over the whole page of
 * conversations rather than a query per row — an inbox is the page most likely
 * to be opened with hundreds of rows behind it, and N+1 there is how a list
 * view becomes a timeout.
 */

export type ConversationListItem = {
  id: string
  contactName: string | null
  channel: string
  agentName: string
  status: string
  startedAt: string
  lastMessageAt: string
  lastMessage: string
  lastRole: string | null
  /**
   * Последнее слово — за человеком из кабинета (ответ оператора).
   *
   * «Ждёт человека» раньше считалось как handoff + последнее слово за
   * клиентом. Но передача человеку сама кончается репликой бота («передаю
   * менеджеру», «оставьте телефон»), и такой диалог в «Ждут вас» не попадал —
   * панель писала «Всё спокойно» ровно тогда, когда клиент ждал. Ждёт тот
   * диалог у человека, где человек ещё не ответил.
   */
  lastOperator: boolean
  /** Владелец закрыл диалог, и после этого в нём никто не писал. */
  closed: boolean
  messageCount: number
  /** Теги через запятую («доставка, возврат») — кабинет и агент. */
  tags: string
  /** Оценка клиента: 1 — 👍, -1 — 👎, null — ещё не оценил. */
  csat: number | null
}

/** Messages are stored as AI-SDK parts; the inbox needs plain text. */
export function textFromParts(partsJson: string): string {
  try {
    const parts = JSON.parse(partsJson) as Array<{ type: string; text?: string }>
    return parts
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join("")
  } catch {
    return partsJson
  }
}

/**
 * Закрыт ли диалог: владелец его закрыл, и после этого сообщений не было.
 * Новое сообщение (клиента или агента) сдвигает lastMessageAt за отметку —
 * диалог снова в работе без единой записи «переоткрыть».
 */
export function isClosed(closedAt: Date | null, lastMessageAt: Date): boolean {
  return closedAt !== null && closedAt.getTime() >= lastMessageAt.getTime()
}

/**
 * Закрыть диалог или вернуть его в работу. null — диалога у этого воркспейса
 * нет. Закрытие заодно возвращает диалог агенту: «вопрос решён» значит, что
 * следующий вопрос этого клиента — уже новое обращение, и встретить его
 * должен бот, а не молчание оставшейся с прошлого раза передачи человеку.
 */
export async function setConversationClosed(
  workspaceId: string,
  id: string,
  closed: boolean,
): Promise<{ closed: boolean; status: string } | null> {
  const [row] = await db
    .update(schema.conversations)
    .set(
      closed
        ? { closedAt: sql`greatest(now(), last_message_at)`, status: "active" }
        : { closedAt: null },
    )
    .where(and(eq(schema.conversations.id, id), eq(schema.conversations.workspaceId, workspaceId)))
    .returning({
      status: schema.conversations.status,
      closedAt: schema.conversations.closedAt,
      lastMessageAt: schema.conversations.lastMessageAt,
    })
  return row ? { closed: isClosed(row.closedAt, row.lastMessageAt), status: row.status } : null
}

/** Каналы, по которым пишут клиенты. Песочница (web) — проверки владельца. */
export const LEAD_CHANNELS = ["telegram", "instagram", "whatsapp", "widget"] as const
export const LEAD_PERIODS = [7, 30, 90] as const

/**
 * Фильтр списка лидов на странице CRM: откуда пришёл клиент, какой агент его
 * встретил и когда начался разговор. Всё необязательно.
 */
export type ConversationFilter = {
  channel?: (typeof LEAD_CHANNELS)[number]
  agentId?: string
  /** Разговор начался не раньше стольких дней назад. */
  sinceDays?: (typeof LEAD_PERIODS)[number]
  /** Без песочницы: лиды — это клиенты, а не проверки владельца. */
  customersOnly?: boolean
}

/**
 * Фильтр из строки запроса. Незнакомые значения молча отбрасываются: ссылка
 * со старым или опечатанным параметром покажет всех, а не ошибку.
 */
export function parseLeadFilter(q: {
  channel?: string
  agentId?: string
  days?: string
}): ConversationFilter {
  const channel = (LEAD_CHANNELS as readonly string[]).includes(q.channel ?? "")
    ? (q.channel as ConversationFilter["channel"])
    : undefined
  const days = Number(q.days)
  const sinceDays = (LEAD_PERIODS as readonly number[]).includes(days)
    ? (days as ConversationFilter["sinceDays"])
    : undefined
  const agentId = q.agentId && q.agentId.length <= 64 ? q.agentId : undefined
  return { channel, agentId, sinceDays, customersOnly: true }
}

function conversationWhere(workspaceId: string, f: ConversationFilter) {
  return and(
    eq(schema.conversations.workspaceId, workspaceId),
    f.customersOnly ? ne(schema.conversations.channel, "web") : undefined,
    f.channel ? eq(schema.conversations.channel, f.channel) : undefined,
    f.agentId ? eq(schema.conversations.agentId, f.agentId) : undefined,
    f.sinceDays
      ? gte(schema.conversations.startedAt, sql`now() - (${f.sinceDays} || ' days')::interval`)
      : undefined,
  )
}

/** Сколько диалогов под фильтром — для строки «Найдено: N» над списком лидов. */
export async function countConversations(
  workspaceId: string,
  filter: ConversationFilter,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.conversations)
    .where(conversationWhere(workspaceId, filter))
  return row?.n ?? 0
}

export async function listConversations(
  workspaceId: string,
  limit = 50,
  offset = 0,
  filter: ConversationFilter = {},
): Promise<ConversationListItem[]> {
  const rows = await db
    .select({
      id: schema.conversations.id,
      contactName: schema.conversations.contactName,
      channel: schema.conversations.channel,
      agentName: schema.agents.name,
      status: schema.conversations.status,
      startedAt: schema.conversations.startedAt,
      lastMessageAt: schema.conversations.lastMessageAt,
      closedAt: schema.conversations.closedAt,
      tags: schema.conversations.tags,
      csat: schema.conversations.csat,
    })
    .from(schema.conversations)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.conversations.agentId))
    .where(conversationWhere(workspaceId, filter))
    .orderBy(desc(schema.conversations.lastMessageAt))
    .limit(limit)
    .offset(offset)

  if (rows.length === 0) return []

  const ids = rows.map((r) => r.id)
  const counts = await db
    .select({
      conversationId: schema.messages.conversationId,
      n: sql<number>`count(*)::int`,
    })
    .from(schema.messages)
    .where(inArray(schema.messages.conversationId, ids))
    .groupBy(schema.messages.conversationId)
  const countBy = new Map(counts.map((c) => [c.conversationId, c.n]))

  // Last message per conversation: DISTINCT ON is the one index-friendly way to
  // do this in Postgres without a window-function subquery per row.
  const lastRows = await db.execute(sql`
    select distinct on (conversation_id) conversation_id, parts_json, role
    from messages
    where ${inArray(schema.messages.conversationId, ids)}
    order by conversation_id, created_at desc
  `)
  const lastBy = new Map(
    (
      lastRows as unknown as Array<{ conversation_id: string; parts_json: string; role: string }>
    ).map((r) => [r.conversation_id, r]),
  )

  return rows.map(({ closedAt, ...r }) => {
    const last = lastBy.get(r.id)
    return {
      ...r,
      closed: isClosed(closedAt, r.lastMessageAt),
      startedAt: r.startedAt.toISOString(),
      lastMessageAt: r.lastMessageAt.toISOString(),
      lastMessage: last ? textFromParts(last.parts_json) : "",
      lastRole: last?.role ?? null,
      lastOperator: last ? isOperatorMessage(last.parts_json) : false,
      messageCount: countBy.get(r.id) ?? 0,
    }
  })
}

export type TranscriptMessage = {
  id: string
  role: string
  text: string
  createdAt: string
  /** True when a human typed this, not the agent — the inbox labels it. */
  operator: boolean
}

/** Manual replies are stored as assistant turns with an `operator` marker in
 *  the parts, so the customer-facing transcript stays in order while the inbox
 *  can still show who actually spoke. */
function isOperatorMessage(partsJson: string): boolean {
  try {
    const parts = JSON.parse(partsJson) as Array<{ operator?: boolean }>
    return parts.some((p) => p.operator === true)
  } catch {
    return false
  }
}

/**
 * One conversation's transcript. Scoped by workspace in the same query as the
 * lookup — an id from another workspace must read as "not found", never as an
 * empty transcript, which would confirm the id exists.
 */
export async function getConversation(
  workspaceId: string,
  conversationId: string,
): Promise<{
  conversation: ConversationListItem
  messages: TranscriptMessage[]
} | null> {
  const [conv] = await db
    .select({
      id: schema.conversations.id,
      contactName: schema.conversations.contactName,
      channel: schema.conversations.channel,
      agentName: schema.agents.name,
      status: schema.conversations.status,
      startedAt: schema.conversations.startedAt,
      lastMessageAt: schema.conversations.lastMessageAt,
      closedAt: schema.conversations.closedAt,
      tags: schema.conversations.tags,
      csat: schema.conversations.csat,
    })
    .from(schema.conversations)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.conversations.agentId))
    .where(
      and(
        eq(schema.conversations.id, conversationId),
        eq(schema.conversations.workspaceId, workspaceId),
      ),
    )
    .limit(1)
  if (!conv) return null

  // Последние 500, а не первые: длинный диалог открывался на своём начале, и
  // оператор, взявший разговор на себя, не видел, о чём человек спрашивает
  // сейчас — приходилось листать вниз через всю историю.
  const rows = (
    await db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.conversationId, conversationId))
      .orderBy(desc(schema.messages.createdAt))
      .limit(500)
  ).reverse()

  const messages = rows.map((m) => ({
    id: m.id,
    role: m.role,
    text: textFromParts(m.partsJson),
    createdAt: m.createdAt.toISOString(),
    operator: isOperatorMessage(m.partsJson),
  }))

  const { closedAt, ...item } = conv
  return {
    conversation: {
      ...item,
      closed: isClosed(closedAt, conv.lastMessageAt),
      startedAt: conv.startedAt.toISOString(),
      lastMessageAt: conv.lastMessageAt.toISOString(),
      lastMessage: messages.at(-1)?.text ?? "",
      lastRole: messages.at(-1)?.role ?? null,
      lastOperator: messages.at(-1)?.operator ?? false,
      messageCount: messages.length,
    },
    messages,
  }
}
