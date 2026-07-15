import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import type { ModelMessage } from "@replyra/ai"; // re-exported (queue has no direct `ai` dep)

/** Find or create the (workspace, agent, telegram, chatId) conversation. */
export async function loadTelegramConversation(
  workspaceId: string,
  agentId: string,
  chatId: string,
  contactName?: string,
) {
  const rows = await db
    .select()
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        eq(schema.conversations.agentId, agentId),
        eq(schema.conversations.channel, "telegram"),
        eq(schema.conversations.externalChatId, chatId),
      ),
    )
    .limit(1);
  if (rows[0]) return rows[0];

  const [created] = await db
    .insert(schema.conversations)
    .values({
      workspaceId,
      agentId,
      channel: "telegram",
      externalChatId: chatId,
      contactName,
    })
    .returning();
  return created;
}

/** Last N messages as model messages (oldest → newest). */
export async function loadHistory(
  conversationId: string,
  limit = 10,
): Promise<ModelMessage[]> {
  const rows = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conversationId))
    .orderBy(desc(schema.messages.createdAt))
    .limit(limit);
  return rows.reverse().map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: textFromParts(m.partsJson),
  }));
}

function textFromParts(partsJson: string): string {
  try {
    const parts = JSON.parse(partsJson) as Array<{ type: string; text?: string }>;
    return parts
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join("");
  } catch {
    return partsJson;
  }
}

/**
 * Persist a message and bump the conversation's lastMessageAt atomically.
 * `dedupeKey` (unique column) makes the write idempotent under BullMQ retries:
 * a duplicate insert is a no-op (ON CONFLICT DO NOTHING) and skips the bump.
 */
export async function saveTelegramMessage(
  conversationId: string,
  role: string,
  text: string,
  opts: { tokensIn?: number; tokensOut?: number; dedupeKey?: string } = {},
): Promise<{ inserted: boolean }> {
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
      .returning({ id: schema.messages.id });
    if (rows.length === 0) return { inserted: false }; // retry duplicate — already saved
    await tx
      .update(schema.conversations)
      .set({ lastMessageAt: new Date() })
      .where(eq(schema.conversations.id, conversationId));
    return { inserted: true };
  });
}
