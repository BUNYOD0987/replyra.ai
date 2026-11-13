/**
 * Страница «Склад»: то, что кабинет знает о сводке без похода в API.
 * Числа обязаны совпадать с серверными (apps/api: services/stock-monitor) —
 * тест сверяет.
 */

/** Окна сводки, дни. */
export const STOCK_WINDOWS = [7, 30, 90] as const
export type StockWindow = (typeof STOCK_WINDOWS)[number]

/** Остаток, с которого товар считается «заканчивается» (LOW_STOCK_MAX на сервере). */
export const LOW_STOCK_MAX = 3

/** Окно из адреса страницы: только 7, 30 или 90; всё остальное — 30. */
export function parseWindow(raw: string | undefined): StockWindow {
  const n = Number(raw)
  return (STOCK_WINDOWS as readonly number[]).includes(n) ? (n as StockWindow) : 30
}

const KNOWN_ERRORS = ["invalid_key", "forbidden", "rate_limited", "unavailable"] as const
export type StockErrorKey = (typeof KNOWN_ERRORS)[number] | "other"

/**
 * Код отказа складской системы → ключ объяснения в словаре. Незнакомый код
 * (у 1С их больше, и новые появятся) — общая фраза, а не сырой код на экране.
 */
export function errorKey(code: string | null | undefined): StockErrorKey {
  return (KNOWN_ERRORS as readonly string[]).includes(code ?? "")
    ? (code as StockErrorKey)
    : "other"
}

/** Доля найденного в процентах; null — проверок не было, делить не на что. */
export function foundPercent(found: number, checks: number): number | null {
  return checks > 0 ? Math.round((found / checks) * 100) : null
}
