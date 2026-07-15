import { eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import type { Conversation } from "@replyra/db/schema";
import { createLead } from "@replyra/shared";
import { getWebhookUrl } from "./bitrix24";

/**
 * Create a Bitrix24 lead for a conversation if it hasn't been synced yet.
 * Idempotent: guarded by `conversation.crmLeadId` — only fires when null.
 *
 * Called from the web chat module (apps/api) after the first user message.
 * The queue workers call a parallel implementation (they can't import from
 * apps/api), but both use the same createLead from @replyra/shared.
 *
 * Best-effort: failures are logged but never break the chat flow. A missing
 * B24 connection (no webhook) is a no-op.
 */
export async function syncLeadIfNew(
  conversation: Conversation,
  firstMessageText: string,
): Promise<void> {
  // Already synced — skip.
  if (conversation.crmLeadId) return;

  const webhookUrl = await getWebhookUrl(conversation.workspaceId);
  if (!webhookUrl) return; // no B24 connection — nothing to do

  try {
    const leadId = await createLead(webhookUrl, {
      name: conversation.contactName ?? "Foydalanuvchi",
      comment: firstMessageText.slice(0, 1000),
      title: `${conversation.channel} — ${conversation.contactName ?? "suhbat"}`,
      source: conversation.channel,
    });
    // Persist the lead id so we never re-sync this conversation.
    await db
      .update(schema.conversations)
      .set({ crmLeadId: leadId })
      .where(eq(schema.conversations.id, conversation.id));
  } catch (e) {
    // Don't break the chat — just log. The lead can be retried manually.
    console.error(`[crm-sync] failed to create lead for conv ${conversation.id}:`, e);
  }
}
