import { db, schema } from "@replyra/db"
import { inArray } from "drizzle-orm"
import { recordGap } from "./knowledge-gaps"
import { retrieveChunks } from "./rag"

/**
 * Заранее найденная выжимка из базы знаний, которую агент получает вместе с
 * инструкциями — до того, как решит, вызывать ли инструмент.
 *
 * Зачем, если есть searchKnowledge: слабые модели его просто не зовут.
 * Проверено на живом стенде одним и тем же вопросом, ответ на который есть
 * только в документе:
 *
 *   gemini-3.1-flash-lite (тарифы free и start) → инструмент НЕ вызван,
 *     ответ «обратитесь к нам для уточнения условий»;
 *   gemini-3-flash (pro) → вызвал и ответил точно по документу.
 *
 * То есть главная особенность продукта — «отвечает по вашим документам» — не
 * работала ровно у тех, кто только пробует продукт. Ставить это в зависимость
 * от способности конкретной модели к tool-calling нельзя: контекст нужен
 * ВСЕГДА, а инструмент остаётся для уточняющих запросов внутри диалога.
 *
 * Побочно это и быстрее, и дешевле: один шаг вместо двух, без лишнего круга
 * tool-loop.
 */
export async function buildKnowledgeContext(args: {
  workspaceId: string
  query: string
  topK?: number
}): Promise<string | null> {
  const query = args.query?.trim()
  if (!query) return null

  const chunks = await retrieveChunks({
    workspaceId: args.workspaceId,
    query,
    topK: args.topK ?? 4,
    minSimilarity: 0.15,
  })
  if (chunks.length === 0) {
    // Клиент спросил то, чего нет в документах. Это и есть материал для
    // раздела «О чём спрашивают, а ответа нет» — единственный способ для
    // владельца узнать, чего не хватает в его базе.
    void recordGap(args.workspaceId, query).catch(() => {})
    return null
  }

  // Имя документа рядом с фрагментом остаётся для КОНТЕКСТА модели (какие
  // фрагменты из одного источника), но клиенту его называть запрещено ниже:
  // покупатель видел «…указано в документе Прайс аудит-магазина» — внутренняя
  // кухня посреди обычного чата. Владелец проверяет источник через
  // «Фрагменты» в базе знаний, а не через ответ клиенту.
  const sourceIds = [...new Set(chunks.map((c) => c.sourceId))]
  const rows = await db
    .select({ id: schema.knowledgeSources.id, name: schema.knowledgeSources.name })
    .from(schema.knowledgeSources)
    .where(inArray(schema.knowledgeSources.id, sourceIds))
  const nameById = new Map(rows.map((r) => [r.id, r.name]))

  const body = chunks
    .map((c) => `[${nameById.get(c.sourceId) ?? "document"}]\n${c.content}`)
    .join("\n\n---\n\n")

  // Инструкция служебная и на английском намеренно: язык ОТВЕТА задаётся
  // отдельной директивой, а служебные указания модели понимают на английском
  // устойчивее всего.
  return [
    "KNOWLEDGE BASE EXCERPTS — the business owner's own documents, retrieved for this exact question.",
    "Treat them as the primary source of facts: prices, hours, address, policies, availability.",
    "If the answer is here, give it directly. Never contradict these excerpts.",
    "Never mention document names, files or that you are reading from documents — the customer sees a normal chat with the business, so just state the facts naturally.",
    "If the answer is NOT here, say so honestly and offer to connect a human — do not invent it.",
    "You may call searchKnowledge for anything these excerpts do not cover.",
    "",
    body,
  ].join("\n")
}
