/**
 * Ограничение попыток входа ПО АККАУНТУ, а не по адресу.
 *
 * Лимит better-auth считает по IP, а IP берётся из заголовка
 * x-vercel-forwarded-for (иначе за прокси Vercel все посетители делили бы одну
 * корзину и ловили 429 из-за чужих попыток). Через сам Vercel заголовок не
 * подделать — но боевой API отвечает и напрямую по адресу сервера, и туда
 * заголовок кладёт кто угодно: меняя его на каждом запросе, пароль конкретного
 * владельца можно перебирать без ограничений. Проверка это подтвердила на
 * живом хосте.
 *
 * Здесь корзина привязана к e-mail из тела запроса — к тому, что атакующий
 * менять не может, не сменив цель. Поэтому ограничение работает одинаково и
 * через прокси, и при прямом обращении.
 *
 * Память процесса, а не Redis: API работает одним экземпляром, а перезапуск
 * сбрасывает счётчики в СТРОГУЮ сторону — заново, а не в разрешающую.
 */

/** Сколько неудачных попыток подряд допускается для одного адреса. */
const MAX_ATTEMPTS = 10
/** За какое окно они считаются. */
const WINDOW_MS = 15 * 60 * 1000
/** Насколько запирается адрес после превышения. */
const LOCK_MS = 15 * 60 * 1000

type Bucket = { attempts: number[]; lockedUntil: number }

export function createLoginThrottle(opts?: {
  maxAttempts?: number
  windowMs?: number
  lockMs?: number
}) {
  const maxAttempts = opts?.maxAttempts ?? MAX_ATTEMPTS
  const windowMs = opts?.windowMs ?? WINDOW_MS
  const lockMs = opts?.lockMs ?? LOCK_MS
  const buckets = new Map<string, Bucket>()

  /** Один адрес — одна корзина, регистр и пробелы не должны её раздваивать. */
  const norm = (email: string) => email.trim().toLowerCase()

  function prune(now: number) {
    // Ключей ровно столько, сколько адресов пытались войти за окно: чистим,
    // чтобы долго живущий процесс не накапливал их бесконечно.
    for (const [key, b] of buckets) {
      const fresh = b.attempts.filter((t) => now - t < windowMs)
      if (fresh.length === 0 && b.lockedUntil <= now) buckets.delete(key)
      else b.attempts = fresh
    }
  }

  return {
    /** Заперт ли адрес прямо сейчас. Возвращает секунды до разблокировки. */
    retryAfter(email: string, now = Date.now()): number {
      const b = buckets.get(norm(email))
      if (!b || b.lockedUntil <= now) return 0
      return Math.ceil((b.lockedUntil - now) / 1000)
    },

    /** Отметить НЕУДАЧНУЮ попытку. Успешный вход сюда не попадает. */
    fail(email: string, now = Date.now()): void {
      prune(now)
      const key = norm(email)
      const b = buckets.get(key) ?? { attempts: [], lockedUntil: 0 }
      b.attempts = b.attempts.filter((t) => now - t < windowMs)
      b.attempts.push(now)
      if (b.attempts.length >= maxAttempts) {
        b.lockedUntil = now + lockMs
        b.attempts = []
      }
      buckets.set(key, b)
    },

    /** Успешный вход снимает счётчик: владелец, вспомнивший пароль, не наказан. */
    succeed(email: string): void {
      buckets.delete(norm(email))
    },
  }
}
