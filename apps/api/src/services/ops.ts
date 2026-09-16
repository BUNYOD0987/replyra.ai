import { db, schema } from "@replyra/db"
import { describePlatformError } from "@replyra/shared"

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
