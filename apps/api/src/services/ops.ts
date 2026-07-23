import { db, schema } from "@replyra/db"

/**
 * Запись ошибки платформы для Developer-консоли.
 *
 * Никогда не бросает и не ждётся: сбой записи об ошибке не должен маскировать
 * или усугублять исходную ошибку. Поля обрезаются — стек в 100 КБ, прилетевший
 * из недр драйвера, не должен раздувать таблицу.
 */
export function recordPlatformError(e: {
  source: "api" | "queue"
  route?: string | null
  message: string
  stack?: string | null
}): void {
  void db
    .insert(schema.platformErrors)
    .values({
      source: e.source,
      route: e.route?.slice(0, 300) ?? null,
      message: e.message.slice(0, 500),
      stack: e.stack?.slice(0, 4000) ?? null,
    })
    .catch(() => {})
}
