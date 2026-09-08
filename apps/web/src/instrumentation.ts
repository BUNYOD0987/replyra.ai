import * as Sentry from "@sentry/nextjs"

/**
 * Точка входа мониторинга для веба.
 *
 * Клиентского SDK здесь намеренно нет: он добавил бы к каждой странице лендинга
 * ~40 КБ JS, а герой мобильного экрана только что ужали до 25 КБ. Серверные
 * ошибки — те, о которых иначе узнаёшь от клиента; ошибки в браузере видны в
 * консоли и в Vercel. Появится нужда — заводится sentry.client.config.ts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config")
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config")
  }
}

// Ошибки Server Components и proxy.ts Next отдаёт этим хуком, а не throw'ом
// наверх — без него они не доходят до Sentry.
export const onRequestError = Sentry.captureRequestError
