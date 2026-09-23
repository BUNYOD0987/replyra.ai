import { db, schema } from "@replyra/db"
import { describePlatformError } from "@replyra/shared"
import * as Sentry from "@sentry/bun"

/**
 * Запись ошибки платформы для Developer-консоли.
 *
 * Никогда не бросает и не ждётся: сбой записи об ошибке не должен маскировать
 * или усугублять исходную ошибку.
 *
 * Принимает саму ошибку, а не готовые message/stack: настоящая причина сбоя
 * запроса лежит в `cause` (Drizzle кладёт туда ошибку драйвера), и достать её
 * можно только из объекта. Что именно сохранить и как обрезать — решает
 * describePlatformError, общая с воркером очередей.
 */
export function recordPlatformError(e: {
  source: "api" | "queue"
  route?: string | null
  error: unknown
}): void {
  const { message, stack } = describePlatformError(e.error)
  void db
    .insert(schema.platformErrors)
    .values({
      source: e.source,
      route: e.route?.slice(0, 300) ?? null,
      message,
      stack,
    })
    .catch(() => {})
}

/**
 * Сбой, который код поймал сам и пережил — посетитель получил вежливую фразу
 * или ответ без базы знаний. Общий onError такие не видит: исключение не
 * долетает до него. Без этой функции кончившиеся деньги на шлюзе или упавшая
 * модель выглядели в мониторинге как «ноль ошибок», а виджеты у всех клиентов
 * молча отвечали «произошла ошибка».
 *
 * Обрыв запроса самим посетителем (закрыл вкладку посреди ответа) — не сбой:
 * его не шлём, иначе мониторинг утонет в шуме.
 */
export function reportHandledError(e: {
  route: string
  error: unknown
  signal?: AbortSignal
}): boolean {
  if (e.signal?.aborted) return false
  console.error(`[api] ${e.route}:`, e.error)
  Sentry.captureException(e.error, { tags: { route: e.route } })
  recordPlatformError({ source: "api", route: e.route, error: e.error })
  return true
}
