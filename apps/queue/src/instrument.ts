import * as Sentry from "@sentry/node"

/**
 * Error monitoring, initialised before anything else is imported.
 *
 * `Sentry.init()` used to run in index.ts *after* the workers were constructed
 * and after bullmq, ioredis, postgres and undici had already been imported —
 * and @sentry/node instruments those modules at load time. So automatic
 * instrumentation, breadcrumbs and the global uncaught-exception /
 * unhandled-rejection hooks were all inert; only the explicit captureException
 * in the failed-job handler ever fired, meaning a crash *outside* a job was
 * invisible.
 *
 * This module is the first import of the entry point, so ESM evaluates it
 * before any instrumented dependency. Without SENTRY_DSN it stays a no-op and
 * dev/CI run clean, exactly as before.
 */
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    // A queue worker's value is in what failed, not in how fast it was.
    tracesSampleRate: 0,
  })
}
