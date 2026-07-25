import type { ModelMessage } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { and, desc, eq } from "drizzle-orm"

/** Find or create the (workspace, agent, instagram, senderId) conversation. */
export async function loadInstagramConversation(
  workspaceId: string,
  agentId: string,
  senderId: string,
  contactName?: string,
) {
  const rows = await db
    .select()
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        eq(schema.conversations.agentId, agentId),
        eq(schema.conversations.channel, "instagram"),
        eq(schema.conversations.externalChatId, senderId),
      ),
    )
    .limit(1)
  if (rows[0]) return rows[0]

  // ON CONFLICT + повторный SELECT вместо голого INSERT: воркер работает с
  // concurrency 4, и два сообщения одного клиента приходят параллельно — оба
  // не находят диалог и оба вставляют. Раньше получалось два диалога на
  // одного человека: раздвоенная история (агент не помнит, что было минуту
  // назад) и два лида в CRM. Уникальный индекс теперь этого не допустит,
  // а DO NOTHING превращает гонку в обычное «уже создано».
  const [created] = await db
    .insert(schema.conversations)
    .values({
      workspaceId,
      agentId,
      channel: "instagram",
      externalChatId: senderId,
      contactName,
    })
    .onConflictDoNothing()
    .returning()
  if (created) return created

  // Вставку выиграл параллельный обработчик — читаем то, что он создал.
  const [existing] = await db
    .select()
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        eq(schema.conversations.agentId, agentId),
        eq(schema.conversations.channel, "instagram"),
        eq(schema.conversations.externalChatId, senderId),
      ),
    )
    .limit(1)
  return existing
}

/** Last N messages as model messages (oldest → newest). */
export async function loadHistory(conversationId: string, limit = 10): Promise<ModelMessage[]> {
  const rows = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conversationId))
    .orderBy(desc(schema.messages.createdAt))
    .limit(limit)
  return rows.reverse().map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: textFromParts(m.partsJson),
  }))
}

function textFromParts(partsJson: string): string {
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
 * Возвращает КАНОНИЧЕСКИЙ сохранённый текст (зеркало saveTelegramMessage).
 * На stall/retry ответ регенерируется (temperature>0); доставлять надо то,
 * что записано первым, иначе клиент получит не то, что в транскрипте.
 */
export async function saveInstagramMessage(
  conversationId: string,
  role: string,
  text: string,
  opts: { tokensIn?: number; tokensOut?: number; dedupeKey?: string } = {},
): Promise<{ inserted: boolean; text: string }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .insert(schema.messages)
      .values({
        conversationId,
        role,
        partsJson: JSON.stringify([{ type: "text", text }]),
        tokensIn: opts.tokensIn ?? 0,
        tokensOut: opts.tokensOut ?? 0,
        dedupeKey: opts.dedupeKey,
      })
      .onConflictDoNothing({ target: schema.messages.dedupeKey })
      .returning({ id: schema.messages.id })
    if (rows.length === 0) {
      if (opts.dedupeKey) {
        const [existing] = await tx
          .select({ partsJson: schema.messages.partsJson })
          .from(schema.messages)
          .where(eq(schema.messages.dedupeKey, opts.dedupeKey))
          .limit(1)
        if (existing) return { inserted: false, text: textFromParts(existing.partsJson) }
      }
      return { inserted: false, text }
    }
    await tx
      .update(schema.conversations)
      .set({ lastMessageAt: new Date() })
      .where(eq(schema.conversations.id, conversationId))
    return { inserted: true, text }
  })
}
