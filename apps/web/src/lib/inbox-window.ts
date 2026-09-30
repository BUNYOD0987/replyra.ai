/**
 * Сколько диалогов показывает инбокс и как их набрать.
 *
 * Раньше страница брала 50 последних диалогов и не листала дальше: 51-й и
 * более старые в «Диалогах» были недоступны вовсе, и поиск их тоже не находил.
 * Теперь размер окна живёт в адресе (?more=100) и растёт кнопкой «Показать
 * ещё» шагом в страницу. Окно — всегда начало списка, а не подгруженные хвосты:
 * автообновление перечитывает его целиком, и новые сообщения, переставляющие
 * диалоги, не задваивают строки и не теряют открытый диалог.
 */

/** Шаг кнопки «Показать ещё» и размер окна по умолчанию. */
export const INBOX_PAGE = 50
/** API отдаёт не больше 200 диалогов за запрос (clampLimit в modules/conversations). */
export const INBOX_CHUNK = 200
/**
 * Потолок окна: страница перечитывает его при каждом автообновлении. Тысяча
 * диалогов — пять запросов к API раз в несколько секунд; дальше нужен поиск
 * на сервере, а не бесконечный список.
 */
export const INBOX_MAX = 1000

/** Размер окна из ?more=: целые страницы, от одной до потолка; мусор — одна страница. */
export function inboxWindowSize(more: string | undefined): number {
  const n = Number.parseInt(more ?? "", 10)
  if (!Number.isFinite(n) || n <= INBOX_PAGE) return INBOX_PAGE
  return Math.min(Math.ceil(n / INBOX_PAGE) * INBOX_PAGE, INBOX_MAX)
}

/**
 * Первые `size` диалогов кусками по INBOX_CHUNK — и есть ли за ними ещё.
 *
 * Просим на одну строку больше окна: так «есть ещё» узнаётся без отдельного
 * запроса на подсчёт. Короткий кусок значит, что список кончился.
 */
export async function fetchInboxWindow<T>(
  size: number,
  fetchPage: (limit: number, offset: number) => Promise<T[] | null>,
): Promise<{ items: T[]; hasMore: boolean } | null> {
  const want = size + 1
  const rows: T[] = []
  while (rows.length < want) {
    const limit = Math.min(INBOX_CHUNK, want - rows.length)
    const page = await fetchPage(limit, rows.length)
    // Сбой на первом куске — ошибка страницы; на следующих — показываем то,
    // что уже пришло (один сбой не должен прятать весь инбокс), а кнопку
    // оставляем: следующее автообновление дочитает остальное.
    if (!page) return rows.length === 0 ? null : { items: rows, hasMore: true }
    rows.push(...page)
    if (page.length < limit) break
  }
  return { items: rows.slice(0, size), hasMore: rows.length > size }
}
