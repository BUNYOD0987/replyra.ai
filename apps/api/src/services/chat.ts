import { db, schema } from "@replyra/db"
import type { Conversation } from "@replyra/db/schema"
import { and, desc, eq } from "drizzle-orm"

/**
 * Reuse the most recent conversation for (workspace, agent, channel), or create
 * one. `useChat` re-POSTs the whole history each turn and sends no conversation
 * id, so we must NOT mint a new conversation per message.
 */
export async function loadOrCreateConversation(
  workspaceId: string,
  agentId: string,
  channel: string,
): Promise<Conversation> {
  const [existing] = await db
    .select()
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        eq(schema.conversations.agentId, agentId),
        eq(schema.conversations.channel, channel),
      ),
    )
    .orderBy(desc(schema.conversations.lastMessageAt))
    .limit(1)
  if (existing) return existing

  const [created] = await db
    .insert(schema.conversations)
    .values({ workspaceId, agentId, channel })
    .returning()
  return created
}

/** Сообщение песочницы в форме UIMessage — только текст, без служебных частей. */
export type SandboxHistoryMessage = {
  id: string
  role: "user" | "assistant"
  parts: { type: "text"; text: string }[]
}

/**
 * Хвост переписки песочницы для восстановления после перезагрузки страницы.
 *
 * Раньше после F5 песочница открывалась пустой, хотя сервер продолжал тот же
 * диалог: переписка оставалась только в «Диалогах». Диалог не создаётся —
 * только ищется тем же порядком, что и в loadOrCreateConversation.
 *
 * Только текст: вызовы инструментов и step-start из сохранённых частей
 * вернулись бы в следующий POST /chat, и validateUIMessages мог бы отвергнуть
 * запрос целиком. Хвост ограничен: useChat пересылает всю историю на каждом
 * ходе, и старые проверки не должны раздувать каждый следующий запрос.
 */
export async function loadSandboxHistory(
  workspaceId: string,
  agentId: string,
  limit = 40,
): Promise<SandboxHistoryMessage[]> {
  const [conv] = await db
    .select({ id: schema.conversations.id })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        eq(schema.conversations.agentId, agentId),
        eq(schema.conversations.channel, "web"),
      ),
    )
    .orderBy(desc(schema.conversations.lastMessageAt))
    .limit(1)
  if (!conv) return []

  const rows = await db
    .select({
      id: schema.messages.id,
      role: schema.messages.role,
      partsJson: schema.messages.partsJson,
    })
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conv.id))
    .orderBy(desc(schema.messages.createdAt))
    .limit(limit)

  const out: SandboxHistoryMessage[] = []
  for (const m of rows.reverse()) {
    if (m.role !== "user" && m.role !== "assistant") continue
    let text = ""
    try {
      const parts = JSON.parse(m.partsJson) as Array<{ type?: string; text?: string }>
      text = parts
        .filter((p) => p.type === "text")
        .map((p) => p.text ?? "")
        .join("")
    } catch {
      continue
    }
    if (!text.trim()) continue
    out.push({ id: m.id, role: m.role, parts: [{ type: "text", text }] })
  }
  // Хвост не должен начинаться с ответа без вопроса.
  while (out[0]?.role === "assistant") out.shift()
  return out
}

/** Insert one message (parts stored as JSON) and bump the conversation clock. */
export async function persistMessage(
  conversationId: string,
  role: string,
  parts: unknown,
  tokens: { tokensIn: number; tokensOut: number } = { tokensIn: 0, tokensOut: 0 },
): Promise<void> {
  await db.insert(schema.messages).values({
    conversationId,
    role,
    partsJson: JSON.stringify(parts),
    tokensIn: tokens.tokensIn,
    tokensOut: tokens.tokensOut,
  })
  await db
    .update(schema.conversations)
    .set({ lastMessageAt: new Date() })
    .where(eq(schema.conversations.id, conversationId))
}

/** Record a metered usage event. No-op for zero/unknown quantities. */
export async function recordUsage(workspaceId: string, kind: string, qty: number): Promise<void> {
  if (qty <= 0) return
  await db.insert(schema.usageEvents).values({ workspaceId, kind, qty })
}
