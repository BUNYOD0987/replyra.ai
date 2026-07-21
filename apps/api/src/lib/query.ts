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
