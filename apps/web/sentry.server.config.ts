import * as Sentry from "@sentry/nextjs"

// Ошибки серверного рантайма веба: Server Components, роут-хендлеры, экшены.
// Без SENTRY_DSN не инициализируется — дев и CI остаются чистыми, ровно так же
// это устроено в apps/api и apps/queue: один ключ включает мониторинг везде.
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    // Нужны поломки, а не профиль скорости: трассировку не собираем, чтобы не
    // жечь квоту событий и не добавлять веса запросу.
    tracesSampleRate: 0,
  })
}
