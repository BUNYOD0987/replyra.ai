import { db, schema } from "@replyra/db"
import { inArray } from "drizzle-orm"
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
/**
 * Что получает агент, когда фактов о бизнесе нет.
 *
 * Раньше в этом случае он не получал НИЧЕГО: функция возвращала null, и все
 * запреты «не выдумывай» оставались внутри ветки, где документы нашлись. То
 * есть ровно там, где риск максимальный — база пустая или вопрос мимо неё —
 * агент оставался без единого ограничения и отвечал общими знаниями модели.
 *
 * Воспроизведено 31.07.2026: виджет подключён к агенту с нулём источников,
 * вопрос «работаете ли в воскресенье?» — ответ «работаем ежедневно, без
 * выходных, с 10:00 до 20:00». Всё выдумано, уверенным тоном, голосом чужого
 * магазина, его покупателю. Это ровно то, чего лендинг обещает не делать
 * («отвечает по загруженному прайсу, а не выдумывает»), и попасть в такое
 * состояние легко: подключение канала само переводит агента в активные, а
 * наличие знаний при этом не проверяется.
 *
 * Последняя строка обязательна. Без неё запрет получается слишком широким:
 * на «привет» агент начинал бы обещать «уточнить у коллеги», и продукт
 * выглядел бы сломанным там, где никаких фактов не требуется.
 *
 * Служебный текст на английском — как и в ветке с найденными фрагментами:
 * язык ОТВЕТА задаётся отдельной директивой.
 */
export const NO_KNOWLEDGE_DIRECTIVE = [
  "NO BUSINESS FACTS AVAILABLE — the owner's documents contain nothing that answers this message.",
  // Голый запрет «не упоминай документы» слабая модель бесплатного тарифа
  // (gemini-3.1-flash-lite) игнорировала: в живой проверке отвечала «в наших
  // документах нет информации». Готовая замена работает надёжнее запрета —
  // модели проще подставить фразу, чем удержать отрицание.
  'You are an employee of this business, not a system. The words "documents", "file", "knowledge base", "database" must never appear in your reply. Instead of "I have no information in the documents" say exactly: "мне нужно уточнить это у коллеги" (ru) / "buni hamkasbimdan aniqlashim kerak" (uz) / "I need to check this with a colleague" (en).',
  "You therefore do not know this business's prices, discounts, working hours, address, delivery terms, stock, warranty or any other specific condition.",
  "Do NOT guess and do NOT fall back on what is typical for similar businesses: never state a number, a time, an address or a condition you did not read in the documents.",
  // «Предложи связать с человеком» здесь было обещанием без механизма: агент
  // говорил «передаю оператору», а передавать было нечем. Теперь передачу
  // делает инструмент requestHuman (см. HANDOFF_RULE) — и только с согласия
  // клиента.
  "If the customer asks for such a fact, say plainly that you will check with a colleague, and offer to pass the question to a manager.",
  // Тот же запрет, что и в ветке с найденными фрагментами. Без него он тут не
  // действовал, и в живой проверке агент ответил «нет информации в наших
  // документах» — покупателю магазина не должно быть видно, что за ответами
  // стоит чья-то база знаний. Он пришёл в чат магазина, а не в нашу админку.
  "Never mention documents, files, a knowledge base or that you look anything up — say it as a person would: you need to check with a colleague.",
  "Greetings, thanks, small talk and general questions about how you can help need no documents — answer those normally and warmly.",
].join("\n")

export async function buildKnowledgeContext(args: {
  workspaceId: string
  query: string
  topK?: number
}): Promise<string> {
  const query = args.query?.trim()
  // Пустой запрос (одни эмодзи, стикер) — фактов всё равно нет, а значит и
  // выдумывать их нельзя: возвращаем запрет, а не пустоту.
  if (!query) return NO_KNOWLEDGE_DIRECTIVE

  const chunks = await retrieveChunks({
    workspaceId: args.workspaceId,
    query,
    topK: args.topK ?? 4,
    minSimilarity: 0.15,
  })
  // Пробел базы знаний здесь больше не пишется: «поиск ничего не нашёл»
  // означал и «привет», и не означал вопроса, на который фрагменты нашлись,
  // но ответа в них нет. Решает ответ модели — см. admitsNoAnswer.
  if (chunks.length === 0) return NO_KNOWLEDGE_DIRECTIVE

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
    // Та же фраза, что в NO_KNOWLEDGE_DIRECTIVE: по ней вопрос попадает в
    // «О чём спрашивают, а ответа нет».
    'If the answer is NOT here, do not invent it: say exactly "мне нужно уточнить это у коллеги" (ru) / "buni hamkasbimdan aniqlashim kerak" (uz) / "I need to check this with a colleague" (en), and offer to pass the question to a manager.',
    "You may call searchKnowledge for anything these excerpts do not cover.",
    "",
    body,
  ].join("\n")
}
