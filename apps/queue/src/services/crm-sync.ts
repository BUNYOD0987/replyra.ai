import { db, schema } from "@replyra/db"
import type { Conversation } from "@replyra/db/schema"
import { b24LeadTitle, createAmoLead, createLead, decryptSecret } from "@replyra/shared"
import { and, eq, isNull } from "drizzle-orm"

/**
 * Create a Bitrix24 lead for a conversation if it hasn't been synced yet.
 * Worker-side mirror of apps/api/src/services/crm-sync.ts — the queue app
 * can't import from apps/api, so this duplicates the (small) DB lookup + the
 * createLead call (which itself lives in @replyra/shared, shared by both).
 *
 * Idempotent: guarded by `conversation.crmLeadId`. Best-effort: failures are
 * logged but never break the message pipeline.
 */
/** Временная метка «лид создаётся»: занимает поле на время внешнего вызова. */
const CRM_PENDING = "pending"

export async function syncLeadIfNew(
  conversation: Conversation,
  firstMessageText: string,
): Promise<void> {
  if (conversation.crmLeadId) return

  // Заявка на создание лида — атомарная. Проверка «crmLeadId пустой» читала
  // поле из объекта, загруженного ДО внешнего вызова: при concurrency 4 два
  // сообщения одного клиента проходили проверку одновременно и создавали в
  // CRM двух клиентов из одного. Ставим метку заранее, под условием «ещё не
  // занято»: выигрывает ровно один обработчик, остальные выходят.
  const claim = await db
    .update(schema.conversations)
    .set({ crmLeadId: CRM_PENDING })
    .where(
      and(eq(schema.conversations.id, conversation.id), isNull(schema.conversations.crmLeadId)),
    )
    .returning({ id: schema.conversations.id })
  if (claim.length === 0) return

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

  // Whichever CRM the workspace connected. Both connection endpoints refuse
  // a second CRM with 409 other_crm_connected, so at most one row exists;
  // Bitrix24 first only because it came first.
  const [b24] = await db
    .select()
    .from(schema.bitrix24Connections)
    .where(eq(schema.bitrix24Connections.workspaceId, conversation.workspaceId))
    .limit(1)

  const [amo] = b24
    ? []
    : await db
        .select()
        .from(schema.amocrmConnections)
        .where(eq(schema.amocrmConnections.workspaceId, conversation.workspaceId))
        .limit(1)

  if (!b24 && (!amo || amo.status !== "active")) {
    // CRM не подключена — метку надо снять, иначе подключённая позже CRM уже
    // не получит этот диалог.
    await db
      .update(schema.conversations)
      .set({ crmLeadId: null })
      .where(
        and(
          eq(schema.conversations.id, conversation.id),
          eq(schema.conversations.crmLeadId, CRM_PENDING),
        ),
      )
      .catch(() => {})
    return
  }

  try {
    const leadId = b24
      ? await createLead(decryptSecret(b24.webhookUrlEncrypted), fields)
      : await createAmoLead(
          amo.subdomain,
          amo.domain,
          decryptSecret(amo.accessTokenEncrypted),
          fields,
        )
    await db
      .update(schema.conversations)
      .set({ crmLeadId: leadId })
      .where(eq(schema.conversations.id, conversation.id))
  } catch (e) {
    // Внешний вызов не удался — снимаем метку, иначе диалог навсегда останется
    // «в процессе» и лид не создастся уже никогда.
    await db
      .update(schema.conversations)
      .set({ crmLeadId: null })
      .where(
        and(
          eq(schema.conversations.id, conversation.id),
          eq(schema.conversations.crmLeadId, CRM_PENDING),
        ),
      )
      .catch(() => {})
    console.error(`[crm-sync] failed to create lead for conv ${conversation.id}:`, e)
  }
}
