export type TrendPoint = { day: string; count: number }

/**
 * Подпись дня на оси графика — на языке интерфейса: «1 сент.», «1-sen»,
 * «Sep 1». Раньше во всех языках стояло «09-01», и по-русски это читалось
 * как 9 января.
 *
 * Названия месяцев и порядок — из сообщений (analyticsB.monthsShort и
 * dayMonth), а не из Intl.DateTimeFormat: в Chrome нет данных узбекской
 * локали, и Intl там выдаёт «M09 1» (на сервере в Node — «1-sen», так что
 * разъезжалась бы ещё и гидратация).
 *
 * `day` — календарный день по Ташкенту ("2026-07-11"). Eden Treaty сам
 * превращает такие строки в Date — полночь UTC, — поэтому день и месяц
 * берём в UTC: в поясе западнее Гринвича та же полночь уже вчерашний день.
 * Единственная точка правды для графиков аналитики.
 */
export function dayLabel(
  day: string | Date,
  format: (parts: { day: number; month: number }) => string,
): string {
  const d = day instanceof Date ? day : new Date(day)
  if (Number.isNaN(d.getTime())) return String(day)
  return format({ day: d.getUTCDate(), month: d.getUTCMonth() })
}
