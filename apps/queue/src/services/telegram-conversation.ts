import type { ModelMessage } from "@replyra/ai" // re-exported (queue has no direct `ai` dep)
import { db, schema } from "@replyra/db"
import { and, desc, eq } from "drizzle-orm"
import type { TelegramCarrier } from "./telegram-carrier"

/**
 * Найти или создать диалог (workspace, agent, telegram, chatId, носитель).
 *
 * Носитель обязателен: в приватном чате Bot API отдаёт chat.id, равный user id,
 * и MTProto — тот же user id. Без различения бот и личный номер писали в одну
 * переписку, а ответ оператора уходил не туда, откуда пришло сообщение.
 */
export async function loadTelegramConversation(
  workspaceId: string,
  agentId: string,
  chatId: string,
  contactName: string | undefined,
  carrier: TelegramCarrier,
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
        eq(schema.conversations.carrier, carrier),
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
      channel: "telegram",
      externalChatId: chatId,
      carrier,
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
        eq(schema.conversations.channel, "telegram"),
        eq(schema.conversations.externalChatId, chatId),
        eq(schema.conversations.carrier, carrier),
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
 * Persist a message and bump the conversation's lastMessageAt atomically.
 * `dedupeKey` (unique column) makes the write idempotent under BullMQ retries:
 * a duplicate insert is a no-op (ON CONFLICT DO NOTHING) and skips the bump.
 *
 * Returns the CANONICAL persisted text. On a duplicate it is the text stored the
 * first time — not `text`, which for an assistant reply is regenerated at
 * temperature>0 on a stall/retry and would otherwise let the delivered message
 * diverge from the transcript. Callers that deliver a message must send the
 * returned `text`, so the customer always receives exactly what was recorded.
 */
export async function saveTelegramMessage(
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
      // Retry duplicate — already saved. Return the text that was persisted the
      // first time so delivery matches the transcript.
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
