import * as Sentry from "@sentry/nextjs"

// Тот же ключ для edge-рантайма (в нём исполняется proxy.ts). Инициализация
// отдельная: у edge свой изолированный рантайм, серверный конфиг туда не
// попадает.
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0,
  })
}
