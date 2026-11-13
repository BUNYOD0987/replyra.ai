/**
 * Шаблоны ответов оператора в «Диалогах» — то, что кабинет знает о них без
 * импорта схемы базы в браузер. Числа обязаны совпадать с серверными
 * (@replyra/db: schema/reply-templates) — тест сверяет.
 */

export const REPLY_TEMPLATE_LIMIT = 30
export const REPLY_TEMPLATE_TITLE_MAX = 60
export const REPLY_TEMPLATE_TEXT_MAX = 2000
/** Потолок одного ответа оператора (POST /conversations/:id/reply). */
export const REPLY_MAX = 4000

export type ReplyTemplate = { id: string; title: string; text: string }

/**
 * Вставить шаблон в поле ответа.
 *
 * Пустое поле — шаблон как есть. Если владелец уже начал писать
 * («Здравствуйте, Азиз!»), шаблон дописывается с новой строки, а не затирает
 * набранное: потерять обращение к клиенту обиднее, чем удалить лишнюю строку.
 * Итог не длиннее одного сообщения — лишнее отрезается от шаблона.
 */
export function insertTemplate(draft: string, text: string): string {
  const head = draft.trimEnd()
  const joined = head ? `${head}\n${text}` : text
  return joined.slice(0, REPLY_MAX)
}

/** Первая строка текста — подпись под названием в списке. */
export function templatePreview(text: string, max = 90): string {
  const line = text.replace(/\s+/g, " ").trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}
