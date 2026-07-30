/**
 * Parse a `?limit=` query param into a sane range. Garbage (`limit=abc`) falls
 * back to the default instead of sending NaN into a SQL LIMIT (postgres.js
 * turns that into an unhandled 500), and the result is clamped to [1, max] so
 * a negative or huge value can't reach the database or a partner API either.
 */
export function clampLimit(raw: string | undefined, fallback: number, max: number): number {
  // Пустое значение (`?limit=`) — это отсутствие, а не ноль: Number("") = 0
  // иначе зажался бы в 1 вместо дефолта.
  if (raw === undefined || raw.trim() === "") return fallback
  const n = Math.floor(Number(raw))
  if (!Number.isFinite(n)) return fallback
  return Math.min(Math.max(n, 1), max)
}

/**
 * Тот же разбор для `?offset=`, но ноль здесь законен — это первая страница.
 * Верхняя граница защищает от `offset=1e18`: postgres такой bigint принимает,
 * но сканирование до него — это запрос, который не вернётся.
 */
export function clampOffset(raw: string | undefined, max = 100_000): number {
  if (raw === undefined || raw.trim() === "") return 0
  const n = Math.floor(Number(raw))
  if (!Number.isFinite(n)) return 0
  return Math.min(Math.max(n, 0), max)
}
