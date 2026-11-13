/**
 * Отказы разбора источника базы знаний, которые повтор не исправит: сам файл
 * пустой, битый или не того формата. Воркер (apps/queue, ingestion) не
 * гоняет такие задачи по пять раз, а кабинет не показывает у них кнопку
 * «Повторить» — только причину и что с ней сделать.
 *
 * Сетевые сбои, отказ модели эмбеддингов и «не удалось прочитать ни одной
 * страницы сайта» сюда не входят: сайт мог просто лежать, повтор оправдан.
 *
 * Отдельный модуль, а не корень пакета: кабинет импортирует его в браузер, а
 * в корне лежит node:dns.
 */
export const PERMANENT_INGEST_ERRORS = [
  "file_missing",
  "file_unreadable",
  "file_too_complex",
  "unsupported_format",
  "legacy_office",
  "no_text_extracted",
  // Google Таблица закрыта для чтения по ссылке или ссылка не на таблицу:
  // повтор не поможет, пока владелец не откроет доступ или не вставит другую.
  "sheet_not_public",
  "sheet_link_invalid",
] as const

export function isPermanentIngestError(code: string | undefined | null): boolean {
  return (PERMANENT_INGEST_ERRORS as readonly string[]).includes(code ?? "")
}
