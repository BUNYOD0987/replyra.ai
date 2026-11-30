import { db, schema } from "@replyra/db"
import { tool } from "ai"
import { and, eq } from "drizzle-orm"
import { z } from "zod"

/**
 * Теги диалога силами самого агента.
 *
 * Владелец ставил теги руками (панель «Клиент») — честно говоря, почти никто
 * не ставит. Аналитика спроса была об одной теме, которую клиент назвал
 * полностью, и всё. Теперь агент сам помечает диалог темой в момент ответа:
 * «доставка», «возврат», «продажа» — и сводка складывается сама.
 *
 * Теги дописываются к существующим (поставленным владельцем) без дублей;
 * серверное ограничение — 12 тегов на диалог, здесь то же.
 */

/** Правило для модели. Добавляется к инструкциям только вместе с инструментом. */
export const TAG_RULE =
  "TAGGING THIS CONVERSATION: the tagConversation tool adds short topic labels to this conversation for the owner's statistics. " +
  'After you understand what the conversation is about, call it once with 1-3 labels: what the customer wants (for example: "order", "delivery", "price", "complaint", "return", "availability"). ' +
  "Use the customer's language. Do not call it more than once per conversation topic, and do not call it for small talk or greetings."

/** Слитые теги: существующие + новые, без повторов, не больше 12. */
export function mergeTags(existing: string, incoming: string[]): string {
  const all = [...existing.split(",").map((t) => t.trim()), ...incoming.map((t) => t.trim())]
  const seen = new Set<string>()
  const merged: string[] = []
  for (const tag of all) {
    const key = tag.toLowerCase()
    if (!tag || seen.has(key)) continue
    seen.add(key)
    merged.push(tag)
    if (merged.length >= 12) break
  }
  return merged.join(", ")
}

export const tagConversation = (args: { workspaceId: string; conversationId: string }) =>
  tool({
    description:
      "Add short topic labels to this conversation for the owner's statistics. Call once when you understand what the conversation is about.",
    inputSchema: z.object({
      tags: z
        .array(z.string().min(1).max(24))
        .min(1)
        .max(3)
        .describe("1-3 short topic labels, in the customer's language"),
    }),
    execute: async ({ tags }) => {
      const [row] = await db
        .select({ tags: schema.conversations.tags })
        .from(schema.conversations)
        .where(
          and(
            eq(schema.conversations.id, args.conversationId),
            eq(schema.conversations.workspaceId, args.workspaceId),
          ),
        )
        .limit(1)
      if (!row) return { tagged: false, reason: "conversation_not_found" }
      const merged = mergeTags(row.tags, tags)
      if (merged === row.tags) return { tagged: true, tags: merged }
      await db
        .update(schema.conversations)
        .set({ tags: merged })
        .where(
          and(
            eq(schema.conversations.id, args.conversationId),
            eq(schema.conversations.workspaceId, args.workspaceId),
          ),
        )
      return { tagged: true, tags: merged }
    },
  })
