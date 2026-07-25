import { db, schema } from "@replyra/db"
import { sql } from "drizzle-orm"

/** Нормализация вопроса для склейки одинаковых по смыслу формулировок. */
export function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200)
}

/**
 * Записать вопрос, на который в базе знаний не нашлось ответа.
 *
 * Это самое ценное, что владелец может узнать от своего бота: клиенты сами
 * говорят, чего не хватает в документах. Раньше запись жила внутри инструмента
 * searchKnowledge и срабатывала, только если модель САМА его вызвала. После
 * перехода на пре-ретрив (buildKnowledgeContext) основной путь инструмент не
 * зовёт вовсе — и раздел «О чём спрашивают, а ответа нет» перестал наполняться
 * совсем.
 *
 * Best-effort: сбой записи не должен стоить клиенту ответа.
 */
export async function recordGap(workspaceId: string, query: string): Promise<void> {
  const normalized = normalizeQuery(query)
  if (normalized.length < 3) return
  await db
    .insert(schema.knowledgeGaps)
    .values({ workspaceId, query: query.slice(0, 500), normalized })
    .onConflictDoUpdate({
      target: [schema.knowledgeGaps.workspaceId, schema.knowledgeGaps.normalized],
      set: {
        askedCount: sql`${schema.knowledgeGaps.askedCount} + 1`,
        lastAskedAt: new Date(),
        // Спросили снова после «разобрано» — значит не разобрано.
        resolvedAt: null,
      },
    })
}
