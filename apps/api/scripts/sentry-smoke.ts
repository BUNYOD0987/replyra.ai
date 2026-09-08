import * as Sentry from "@sentry/bun"

/**
 * Проверка, что мониторинг действительно ловит ошибки.
 *
 * Заданный SENTRY_DSN ещё не значит работающий Sentry: ключ может быть от
 * чужого проекта, регион может не совпасть (EU-ключ в US-инстанс не летит),
 * а исходящий трафик с сервера — упереться в фаервол. Всё это выясняется в
 * день аварии, когда события нужны. Скрипт отправляет одно событие и ждёт
 * подтверждения доставки: flush() возвращает false, если очередь не ушла.
 *
 * Лежит в apps/api, а не в корневом scripts/: там не резолвится @sentry/bun —
 * SDK стоит в зависимостях API, а scripts/ не входит ни в один workspace.
 * Заодно это честнее: проверяем ровно тот клиент, которым шлёт сам API.
 *
 * Запуск в проде:
 *   docker compose --env-file .env.prod -f deploy/docker-compose.prod.yml \
 *     run --rm --no-deps api sh -c "cd /app/apps/api && bun run scripts/sentry-smoke.ts"
 */

const dsn = (process.env.SENTRY_DSN ?? "").trim()
if (!dsn) {
  console.error("SENTRY_DSN не задан — мониторинг выключен, отправлять некуда.")
  process.exit(1)
}

// Хост печатаем, ключ — нет: по хосту видно регион и организацию, этого
// достаточно, чтобы поймать «ключ от другого проекта».
console.log(`DSN указывает на: ${new URL(dsn).host}`)

Sentry.init({ dsn, environment: process.env.NODE_ENV ?? "production" })

const eventId = Sentry.captureMessage(
  "Проверка мониторинга Replyra — это ожидаемое событие, не авария",
  "info",
)
const delivered = await Sentry.flush(10_000)

console.log(delivered ? `✅ доставлено, событие ${eventId}` : "❌ очередь не ушла за 10 с")
process.exit(delivered ? 0 : 1)
