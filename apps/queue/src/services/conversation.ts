import type { ModelMessage } from "@replyra/ai" // re-exported (queue has no direct `ai` dep)
import { db, schema } from "@replyra/db"
import { desc, eq } from "drizzle-orm"

/**
 * Channel-agnostic conversation persistence for the workflow runtime.
 *
 * The per-channel services (telegram/instagram/whatsapp-conversation.ts) own
 * find-or-create — that genuinely differs per channel (external id semantics).
 * History and message writes are the same `messages` table everywhere, and the
 * workflow engine receives a ready `conversationId`, so it uses these generic
 * versions with the dedupe contract of saveTelegramMessage (the strictest of
 * the three).
 */

/** Last N messages as model messages (oldest → newest). */
export async function loadConversationHistory(
  conversationId: string,
  limit = 10,
): Promise<ModelMessage[]> {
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
 * Persist a message and bump the conversation's lastMessageAt atomically.
 * Same contract as saveTelegramMessage: `dedupeKey` makes the write idempotent
 * under BullMQ retries, and the CANONICAL first-persisted text is returned so
 * a retried job delivers exactly what the transcript recorded.
 */
export async function saveConversationMessage(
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
