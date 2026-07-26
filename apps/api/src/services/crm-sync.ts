import { db, schema } from "@replyra/db"
import type { Conversation } from "@replyra/db/schema"
import { b24LeadTitle, createAmoLead, createLead } from "@replyra/shared"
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

  // Whichever CRM the workspace connected. Both connection endpoints refuse
  // a second CRM with 409 other_crm_connected, so at most one row exists;
  // Bitrix24 first only because it came first.
  const fields = {
    // Посетитель виджета не представляется — имени просто нет. Здесь стояла
    // узбекская заглушка «Foydalanuvchi», и в русской CRM владельца все
    // анонимные лиды приходили с этим словом: отличить их друг от друга было
    // нельзя, а выглядело как ошибка. Пустое имя честнее — CRM покажет
    // заголовок лида, в котором уже есть канал.
    name: conversation.contactName ?? "",
    comment: firstMessageText.slice(0, 1000),
    title: b24LeadTitle(conversation.channel, conversation.contactName),
    source: conversation.channel,
  }

  try {
    // Расшифровка внутри try, а не до него: decryptSecret бросает на
    // повреждённом шифротексте и при смене ENCRYPTION_KEY. Раньше эти два
    // вызова стояли ВНЕ try, и ошибка улетала необработанным промисом — в
    // Bun это валит процесс API целиком. То есть испорченная CRM-запись
    // одного клиента роняла сервер для всех.
    const webhookUrl = await getWebhookUrl(conversation.workspaceId)
    const amo = webhookUrl ? null : await getAmoCredentials(conversation.workspaceId)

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
