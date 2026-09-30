export type TrendPoint = { day: string; count: number }

/**
 * Подпись дня на оси графика — на языке интерфейса: «1 сент.», «1-sen»,
 * «Sep 1». Раньше во всех языках стояло «09-01», и по-русски это читалось
 * как 9 января.
 *
 * `day` — календарный день по Ташкенту ("2026-07-11"). Eden Treaty сам
 * превращает такие строки в Date — полночь UTC, — поэтому и форматируем в
 * UTC: в поясе западнее Гринвича та же полночь уже вчерашний день.
 * Единственная точка правды для графиков аналитики.
 */
export function dayLabel(day: string | Date, locale: string): string {
  const d = day instanceof Date ? day : new Date(day)
  if (Number.isNaN(d.getTime())) return String(day)
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(d)
}
