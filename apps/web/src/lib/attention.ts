/**
 * Колокольчик кабинета: мелкие правила, которые удобно проверять отдельно от
 * разметки.
 */

/** Как часто колокольчик спрашивает API, пока вкладка видна. */
export const ATTENTION_POLL_MS = 60_000
/** Не чаще этого — при переходах между страницами и открытии списка. */
export const ATTENTION_MIN_GAP_MS = 10_000

/**
 * Число на колокольчике. Нуля не показываем — пустой колокольчик и значит
 * «спокойно». Больше девяти — «9+»: двузначное число не помещается в кружок,
 * а разница между 12 и 17 ждущими владельцу уже не важна.
 */
export function bellBadge(urgent: number): string | null {
  if (!Number.isFinite(urgent) || urgent <= 0) return null
  return urgent > 9 ? "9+" : String(Math.floor(urgent))
}

/** Пора ли спросить API снова: прошло достаточно с прошлого запроса. */
export function attentionIsStale(
  lastAt: number,
  now: number,
  minGap = ATTENTION_MIN_GAP_MS,
): boolean {
  return now - lastAt >= minGap
}

/**
 * «Сколько назад» для строк колокольчика — единицей и числом, а слова берутся
 * из словаря. Не Intl.RelativeTimeFormat: колокольчик рисуется в браузере, а
 * в Chrome нет данных узбекской локали — вместо «4 daqiqa oldin» там выходило
 * «-4 min». (На сервере, в Node, такие подписи форматируются правильно —
 * поэтому панель и «Диалоги» этой бедой не страдают.)
 */
export function agoParts(
  at: string | Date,
  now: Date,
): { unit: "now" | "min" | "hour" | "day"; n: number } {
  const ms = now.getTime() - new Date(at).getTime()
  // Часы сервера и браузера расходятся на секунды: «через минуту» не бывает.
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  if (minutes < 1) return { unit: "now", n: 0 }
  if (minutes < 60) return { unit: "min", n: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { unit: "hour", n: hours }
  return { unit: "day", n: Math.floor(hours / 24) }
}
