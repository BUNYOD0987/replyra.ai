/**
 * Helpers for building safe ILIKE patterns from user input.
 * Pure functions — no DB or network dependencies (unit-testable in isolation).
 */

/**
 * Escape LIKE/ILIKE metacharacters (`%`, `_`, `\`) so user input matches
 * literally. Postgres treats backslash as the default escape character.
 */
export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&")
}

/**
 * До пяти ключевых слов (>3 символов) из свободного вопроса. Используется
 * запасным поиском RAG, когда семантика нашла мало.
 *
 * Пунктуация снимается, иначе слово из вопроса не совпадает с тем же словом в
 * документе: «доставка?» искалось вместе со знаком вопроса и не находило
 * «доставка» в прайсе. Люди пишут с вопросительными знаками, кавычками и
 * запятыми — то есть запасной поиск чаще всего и промахивался.
 */
export function extractKeywords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s.,!?;:()"'«»—–-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 3)
    .slice(0, 5)
}
