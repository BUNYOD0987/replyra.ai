import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import type { Conversation } from "@replyra/db/schema";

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
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(schema.conversations)
    .values({ workspaceId, agentId, channel })
    .returning();
  return created;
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
  });
  await db
    .update(schema.conversations)
    .set({ lastMessageAt: new Date() })
    .where(eq(schema.conversations.id, conversationId));
}

/** Record a metered usage event. No-op for zero/unknown quantities. */
export async function recordUsage(
  workspaceId: string,
  kind: string,
  qty: number,
): Promise<void> {
  if (qty <= 0) return;
  await db.insert(schema.usageEvents).values({ workspaceId, kind, qty });
}
