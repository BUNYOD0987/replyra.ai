import { eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import type { Conversation } from "@replyra/db/schema";
import {
  createLead,
  decryptSecret,
} from "@replyra/shared";

/**
 * Create a Bitrix24 lead for a conversation if it hasn't been synced yet.
 * Worker-side mirror of apps/api/src/services/crm-sync.ts — the queue app
 * can't import from apps/api, so this duplicates the (small) DB lookup + the
 * createLead call (which itself lives in @replyra/shared, shared by both).
 *
 * Idempotent: guarded by `conversation.crmLeadId`. Best-effort: failures are
 * logged but never break the message pipeline.
 */
export async function syncLeadIfNew(
  conversation: Conversation,
  firstMessageText: string,
): Promise<void> {
  if (conversation.crmLeadId) return;

  // Look up the workspace's B24 connection + decrypt the webhook URL.
  const [conn] = await db
    .select()
    .from(schema.bitrix24Connections)
    .where(eq(schema.bitrix24Connections.workspaceId, conversation.workspaceId))
    .limit(1);
  if (!conn) return; // no B24 connection — nothing to do

  const webhookUrl = decryptSecret(conn.webhookUrlEncrypted);

  try {
    const leadId = await createLead(webhookUrl, {
      name: conversation.contactName ?? "Foydalanuvchi",
      comment: firstMessageText.slice(0, 1000),
      title: `${conversation.channel} — ${conversation.contactName ?? "suhbat"}`,
      source: conversation.channel,
    });
    await db
      .update(schema.conversations)
      .set({ crmLeadId: leadId })
      .where(eq(schema.conversations.id, conversation.id));
  } catch (e) {
    console.error(
      `[crm-sync] failed to create lead for conv ${conversation.id}:`,
      e,
    );
  }
}
