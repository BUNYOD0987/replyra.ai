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
 * Кто решает, что ответа нет, — см. admitsNoAnswer ниже.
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

/**
 * Признался ли агент, что ответа у него нет.
 *
 * Пробел базы знаний раньше определялся поиском: «ни один фрагмент не набрал
 * сходства 0.15». Это не работало в обе стороны. С пустой базой поиск не
 * запускался вовсе — и ни один вопрос не записывался. С заполненной порог
 * 0.15 проходит почти любой текст, и бот, честно ответивший «уточню у
 * коллеги» про кроссовки Nike, пробела не оставлял: раздел писал «бот
 * находил ответ на всё». Заодно в пробелы попадали «привет» и «спасибо», если
 * поиск по ним ничего не находил.
 *
 * Что ответа нет, знает только модель — и директивы платформы заставляют её
 * сказать это одной и той же фразой (NO_KNOWLEDGE_DIRECTIVE, «мне нужно
 * уточнить это у коллеги»). По этой фразе в ответе и определяем пробел: она
 * звучит ровно тогда, когда клиент спросил факт, которого нет в документах.
 * Шаблоны терпимы к словам между глаголом и «у коллеги» в пределах одного
 * предложения — живая модель пишет и «уточнить у коллеги детали», и «уточнить
 * актуальное наличие и цены у коллеги».
 */
const NO_ANSWER_PATTERNS = [
  /уточн[а-яё]*[^.?!\n]{0,60}\sу\s+коллег/iu,
  /hamkasb[^.?!\n]{0,60}\saniql/iu,
  /ҳамкасб[^.?!\n]{0,60}\sаниқл/iu,
  /\bcheck\b[^.?!\n]{0,60}\bwith\s+(?:a\s+|my\s+|our\s+)?colleague/iu,
]

export function admitsNoAnswer(reply: string): boolean {
  return NO_ANSWER_PATTERNS.some((re) => re.test(reply))
}

/**
 * Слова, из которых состоит реплика-подтверждение: «хорошо», «ok», «ha
 * mayli», «спасибо, жду». После «уточню у коллеги» клиент часто отвечает
 * именно так, модель повторяет ту же фразу — и в пробелы попадало «хорошо»
 * как вопрос, на который нет ответа. Вопроса в такой реплике нет.
 */
const ACK_WORDS = new Set([
  // ru
  "да",
  "нет",
  "ок",
  "окей",
  "хорошо",
  "ладно",
  "понятно",
  "ясно",
  "спасибо",
  "благодарю",
  "жду",
  "буду",
  "ждать",
  "давайте",
  "давай",
  "можно",
  "пожалуйста",
  "конечно",
  "угу",
  "ага",
  "супер",
  "отлично",
  "и",
  "вам",
  "тогда",
  // uz
  "ha",
  "yoq",
  "yo",
  "q",
  "xop",
  "xo",
  "p",
  "mayli",
  "rahmat",
  "raxmat",
  "kutaman",
  "albatta",
  "iltimos",
  "tushunarli",
  "boladi",
  "bo",
  "ladi",
  "ҳа",
  "йўқ",
  "хоп",
  "майли",
  "раҳмат",
  // en
  "ok",
  "okay",
  "yes",
  "no",
  "thanks",
  "thank",
  "you",
  "sure",
  "fine",
  "great",
  "please",
  "wait",
  "will",
  "i",
  "k",
])

export function isAcknowledgement(message: string): boolean {
  const words = normalizeQuery(message).split(" ").filter(Boolean)
  return words.length > 0 && words.length <= 4 && words.every((w) => ACK_WORDS.has(w))
}

/**
 * Записать вопрос клиента в пробелы, если ответ агента — «уточню у коллеги».
 *
 * Best-effort: сбой записи не должен стоить клиенту ответа. Но и не молча:
 * раньше ошибка глоталась пустым catch, и пустой раздел нельзя было отличить
 * от сломанной записи.
 */
export async function recordGapIfUnanswered(
  workspaceId: string,
  question: string,
  reply: string,
): Promise<boolean> {
  if (!question.trim() || isAcknowledgement(question) || !admitsNoAnswer(reply)) return false
  try {
    await recordGap(workspaceId, question)
    return true
  } catch (e) {
    console.warn(
      `[ai] пробел базы знаний не записан: workspace=${workspaceId} ${e instanceof Error ? e.message : String(e)}`,
    )
    return false
  }
}
