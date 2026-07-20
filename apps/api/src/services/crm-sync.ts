import { db, schema } from "@replyra/db"
import type { Conversation } from "@replyra/db/schema"
import { createAmoLead, createLead } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { getCredentials as getAmoCredentials } from "./amocrm"
import { getWebhookUrl } from "./bitrix24"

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
  if (conversation.crmLeadId) return

  // Whichever CRM the workspace connected. Bitrix24 first only because it
  // came first; a workspace with both connected is not a state the UI can
  // produce, and if it ever is, one lead in one CRM beats two half-leads.
  const fields = {
    name: conversation.contactName ?? "Foydalanuvchi",
    comment: firstMessageText.slice(0, 1000),
    title: `${conversation.channel} — ${conversation.contactName ?? "suhbat"}`,
    source: conversation.channel,
  }

  const webhookUrl = await getWebhookUrl(conversation.workspaceId)
  const amo = webhookUrl ? null : await getAmoCredentials(conversation.workspaceId)

  try {
    let leadId: string
    if (webhookUrl) {
      leadId = await createLead(webhookUrl, fields)
    } else if (amo) {
      leadId = await createAmoLead(amo.subdomain, amo.domain, amo.token, fields)
    } else {
      return // no CRM connected — nothing to do
    }
    // Persist the lead id so we never re-sync this conversation.
    await db
      .update(schema.conversations)
      .set({ crmLeadId: leadId })
      .where(eq(schema.conversations.id, conversation.id))
  } catch (e) {
    // Don't break the chat — just log. The lead can be retried manually.
    console.error(`[crm-sync] failed to create lead for conv ${conversation.id}:`, e)
  }
}
