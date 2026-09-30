import { db, schema } from "@replyra/db"
import { and, desc, eq, inArray, sql } from "drizzle-orm"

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
  messageCount: number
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

export async function listConversations(
  workspaceId: string,
  limit = 50,
  offset = 0,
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
    })
    .from(schema.conversations)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.conversations.agentId))
    .where(eq(schema.conversations.workspaceId, workspaceId))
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

  return rows.map((r) => {
    const last = lastBy.get(r.id)
    return {
      ...r,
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

  return {
    conversation: {
      ...conv,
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
