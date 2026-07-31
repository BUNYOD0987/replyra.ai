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
/**
 * Запирание НАРАСТАЮЩЕЕ, а не фиксированные 15 минут.
 *
 * Обратная сторона привязки к адресу (см. выше) в том, что запереть аккаунт
 * может любой, кто знает почту владельца: десять заведомо неверных попыток —
 * и человек не войдёт в свой кабинет. Аудит 31.07.2026 это подтвердил: после
 * блокировки ПРАВИЛЬНЫЙ пароль тоже получал 429.
 *
 * Полностью убрать это нельзя, не заведя второй фактор или почту для писем —
 * ни того, ни другого пока нет. Но цену можно перераспределить: первая
 * блокировка длится полминуты, а не четверть часа. Владелец, забывший
 * раскладку, ждёт 30 секунд; атакующему, чтобы держать чужой аккаунт
 * закрытым, приходится долбить непрерывно, и каждая следующая блокировка
 * длиннее предыдущей — то есть перебор паролей по-прежнему бессмыслен.
 *
 * Уровень эскалации спадает: час без единой неудачи — и счёт снова с нуля,
 * иначе один давний инцидент навсегда оставлял бы аккаунт на 15 минутах.
 */
const LOCK_STEPS_MS = [30_000, 60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000, 15 * 60_000]
/** Через сколько тишины уровень эскалации забывается. */
const ESCALATION_TTL_MS = 60 * 60 * 1000

type Bucket = { attempts: number[]; lockedUntil: number; level: number; lastFail: number }

export function createLoginThrottle(opts?: {
  maxAttempts?: number
  windowMs?: number
  lockStepsMs?: number[]
  escalationTtlMs?: number
}) {
  const maxAttempts = opts?.maxAttempts ?? MAX_ATTEMPTS
  const windowMs = opts?.windowMs ?? WINDOW_MS
  const lockSteps = opts?.lockStepsMs ?? LOCK_STEPS_MS
  const escalationTtl = opts?.escalationTtlMs ?? ESCALATION_TTL_MS
  const buckets = new Map<string, Bucket>()

  /** Один адрес — одна корзина, регистр и пробелы не должны её раздваивать. */
  const norm = (email: string) => email.trim().toLowerCase()

  function prune(now: number) {
    // Ключей ровно столько, сколько адресов пытались войти за окно: чистим,
    // чтобы долго живущий процесс не накапливал их бесконечно.
    for (const [key, b] of buckets) {
      const fresh = b.attempts.filter((t) => now - t < windowMs)
      // Корзину нельзя выбрасывать, пока помним уровень эскалации: иначе
      // атакующий сбрасывал бы его паузой в минуту и держал бы аккаунт
      // закрытым бесконечными «первыми» блокировками по 30 секунд.
      const forget = b.lastFail === 0 || now - b.lastFail > escalationTtl
      if (fresh.length === 0 && b.lockedUntil <= now && forget) buckets.delete(key)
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
      const b = buckets.get(key) ?? { attempts: [], lockedUntil: 0, level: 0, lastFail: 0 }
      // Давно не ошибались — забываем эскалацию, иначе один прошлогодний
      // инцидент навсегда держал бы аккаунт на максимальной блокировке.
      if (b.lastFail && now - b.lastFail > escalationTtl) b.level = 0
      b.lastFail = now
      b.attempts = b.attempts.filter((t) => now - t < windowMs)
      b.attempts.push(now)
      if (b.attempts.length >= maxAttempts) {
        b.lockedUntil = now + (lockSteps[Math.min(b.level, lockSteps.length - 1)] ?? 0)
        b.level += 1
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
