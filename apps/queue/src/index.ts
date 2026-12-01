// MUST stay first: Sentry instruments bullmq/ioredis/postgres/undici at
// import time, so it has to initialise before any of them are loaded.
import "./instrument"
import { createServer } from "node:http"
import { db, schema } from "@replyra/db"
import { QUEUE, getQueue } from "@replyra/queues"
import { describePlatformError } from "@replyra/shared"
import * as Sentry from "@sentry/node"
import { Worker } from "bullmq"
import { connection } from "./redis"
import { SHEET_REFRESH_EVERY_MS } from "./services/sheet-refresh"
import { pauseUserbotIntake, startUserbots, stopUserbots } from "./services/telegram-userbot"
import { processIngestion } from "./workers/ingestion.worker"
import { processInstagramInbound } from "./workers/instagram-inbound.worker"
import { makeInstagramOutboundProcessor } from "./workers/instagram-outbound.worker"
import {
  OWNER_DIGEST_TASK,
  PRUNE_ERRORS_TASK,
  REFRESH_IG_TOKENS_TASK,
  REFRESH_SHEETS_TASK,
  STATUS_PROBE_TASK,
  WARM_WEB_TASK,
  processMaintenance,
} from "./workers/maintenance.worker"
import { processReminder } from "./workers/reminder.worker"
import { processStudioJob } from "./workers/studio.worker"
import { processTelegramInbound } from "./workers/telegram-inbound.worker"
import { makeOutboundProcessor } from "./workers/telegram-outbound.worker"
import { processWhatsappInbound } from "./workers/whatsapp-inbound.worker"
import { makeWhatsappOutboundProcessor } from "./workers/whatsapp-outbound.worker"
import { processWorkflow } from "./workers/workflow.worker"

/**
 * Channel gate + Redis command budget.
 *
 * `ENABLED_CHANNELS` (comma list; default: all) controls which channel workers
 * start. Maintenance and ingestion always run. In production only `telegram`
 * is enabled until Meta approves the Facebook App — Instagram/WhatsApp workers
 * would poll Redis 24/7 for queues nothing can enqueue into.
 *
 * `drainDelay: 30` (default 5s) matters on a metered Redis (Upstash free):
 * 8 idle workers at the default add up to ~138K commands/day at zero traffic —
 * past the free monthly cap. 30s keeps idle polling ~6× cheaper; job pickup is
 * unaffected (BullMQ wakes workers via BRPOPLPUSH on new jobs, the delay only
 * paces the empty-queue loop).
 */
const ENABLED_CHANNELS = new Set(
  (process.env.ENABLED_CHANNELS ?? "telegram,instagram,whatsapp")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean),
)

const BASE = { connection, drainDelay: 30 } as const

// Outbound workers hold a self-reference so their processors can call
// rateLimit() on a platform 429/throttle. Limiters stay well under each
// platform's burst cap (Telegram ~30 msg/s; Meta Send API is lower).
const workers: Worker[] = [
  new Worker(QUEUE.maintenance, processMaintenance, { ...BASE, concurrency: 4 }),
  new Worker(QUEUE.ingestion, processIngestion, { ...BASE, concurrency: 4 }),
  // Workflow runtime serves every enabled channel, so it runs whenever any of
  // them can enqueue into it (same always-on tier as maintenance/ingestion).
  new Worker(QUEUE.workflow, processWorkflow, { ...BASE, concurrency: 4 }),
  // AI Studio: генерации редкие и долгие — двух одновременных заданий хватит;
  // это же держит расход кредитов провайдера управляемым.
  new Worker(QUEUE.video, processStudioJob, { ...BASE, concurrency: 2 }),
  // Отложенные напоминания клиентам: задачи стоят с delay, воркер шлёт их
  // тем же outbound-каналом Telegram. Всегда включён: напоминания не привязаны
  // к ENABLED_CHANNELS, потому что ставятся уже подключёнными каналами.
  new Worker(QUEUE.reminders, processReminder, { ...BASE, concurrency: 2 }),
]

if (ENABLED_CHANNELS.has("telegram")) {
  const outboundWorker: Worker = new Worker(
    QUEUE.telegramOutbound,
    (job) => makeOutboundProcessor(() => outboundWorker)(job),
    { ...BASE, concurrency: 10, limiter: { max: 25, duration: 1000 } },
  )
  workers.push(
    new Worker(QUEUE.telegramInbound, processTelegramInbound, { ...BASE, concurrency: 4 }),
    outboundWorker,
  )
}

if (ENABLED_CHANNELS.has("instagram")) {
  const igOutboundWorker: Worker = new Worker(
    QUEUE.instagramOutbound,
    (job) => makeInstagramOutboundProcessor(() => igOutboundWorker)(job),
    { ...BASE, concurrency: 5, limiter: { max: 10, duration: 1000 } },
  )
  workers.push(
    new Worker(QUEUE.instagramInbound, processInstagramInbound, { ...BASE, concurrency: 4 }),
    igOutboundWorker,
  )
}

if (ENABLED_CHANNELS.has("whatsapp")) {
  const waOutboundWorker: Worker = new Worker(
    QUEUE.whatsappOutbound,
    (job) => makeWhatsappOutboundProcessor(() => waOutboundWorker)(job),
    { ...BASE, concurrency: 5, limiter: { max: 10, duration: 1000 } },
  )
  workers.push(
    new Worker(QUEUE.whatsappInbound, processWhatsappInbound, { ...BASE, concurrency: 4 }),
    waOutboundWorker,
  )
}

// Успешные задания печатались по строке каждое. При живом трафике это сотни
// строк в минуту, среди которых теряется единственное, что нужно видеть —
// упавшее задание. Провалы логируются всегда; хронику успехов включает
// QUEUE_VERBOSE=1, а полная история и так лежит в Bull Board (/admin/queues).
const verbose = process.env.QUEUE_VERBOSE === "1"

for (const w of workers) {
  w.on("failed", (job, err) => {
    console.error(`[queue] ${w.name} job ${job?.id} failed:`, err.message)
    Sentry.captureException(err, { tags: { queue: w.name, jobId: job?.id } })
    // Провал — в Developer-консоль; запись best-effort, свой сбой глотает.
    // Причину из err.cause и укороченные параметры запроса (вектор эмбеддинга
    // при сбое вставки фрагмента) готовит общая с API describePlatformError.
    const { message, stack } = describePlatformError(err)
    void db
      .insert(schema.platformErrors)
      .values({ source: "queue", route: `${w.name} #${job?.id ?? "?"}`, message, stack })
      .catch(() => {})
  })
  if (verbose) {
    w.on("completed", (job) => console.log(`[queue] ${w.name} job ${job.id} done`))
  }
}

/**
 * Health endpoint.
 *
 * The worker needs no HTTP of its own — it pulls from Redis. This exists so a
 * host can tell a live worker from a crashed one, and because Render only has a
 * free tier for Web Services: a background worker there is paid-only, so on the
 * free plan this process has to answer an HTTP port to be deployable at all.
 *
 * Reports the worker's own view of itself, not just "the process is up": a
 * worker whose Redis connection has dropped is not healthy, however alive its
 * event loop looks.
 */
const PORT = Number(process.env.PORT ?? 3020)
const health = createServer((_req, res) => {
  const redisOk = connection.status === "ready"
  const running = workers.filter((w) => w.isRunning()).length
  const ok = redisOk && running === workers.length && !shuttingDown
  res.writeHead(ok ? 200 : 503, { "Content-Type": "application/json" })
  res.end(
    JSON.stringify({
      ok,
      redis: connection.status,
      workers: `${running}/${workers.length}`,
      queues: workers.map((w) => w.name),
    }),
  )
})
health.listen(PORT, () => console.log(`[queue] health on :${PORT}/health`))

let shuttingDown = false
async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  console.log("[queue] shutting down — waiting for active jobs…")
  health.close()
  // Order matters. Stop READING new Telegram messages first, so nothing new is
  // enqueued into queues that are closing — but keep the MTProto connections
  // open, because the outbound worker still needs them to deliver the replies
  // it is holding. Only once the workers have drained do the sockets go.
  pauseUserbotIntake()
  await Promise.all(workers.map((w) => w.close())) // waits for active jobs
  await stopUserbots().catch(() => {})
  await connection.quit()
  process.exit(0)
}
process.on("SIGTERM", shutdown)
process.on("SIGINT", shutdown)

console.log(`🛠  Replyra queue worker up — queues: ${workers.map((w) => w.name).join(", ")}`)

/**
 * Регулярная чистка platform_errors.
 *
 * Первая повторяющаяся задача в проекте. Ставится при старте воркера, а не
 * cron'ом на хосте: так расписание живёт вместе с кодом и едет вместе с
 * деплоем, а не остаётся забытой строкой в crontab на сервере.
 *
 * jobId фиксирован — BullMQ хранит расписание в Redis, и при каждом рестарте
 * воркера повторная регистрация с тем же id обновляет запись, а не плодит
 * дубликаты. Без этого каждый деплой добавлял бы ещё одну чистку в сутки.
 *
 * Раз в сутки в 4 утра по Ташкенту: позже ночного бэкапа (03:00), чтобы дамп
 * забирал таблицу до чистки, а не после.
 */
void getQueue(QUEUE.maintenance)
  .add(
    PRUNE_ERRORS_TASK,
    { task: PRUNE_ERRORS_TASK, at: 0 },
    {
      jobId: `repeat:${PRUNE_ERRORS_TASK}`,
      repeat: { pattern: "0 4 * * *", tz: "Asia/Tashkent" },
    },
  )
  .catch((e) => console.error("[queue] не удалось поставить чистку в расписание:", e))

/**
 * Самопроверка сайта: каждые 4 минуты открываем главную и вход (см.
 * services/keep-warm.ts — раньше это был подогрев Vercel, теперь сигнал в
 * Sentry, если сайт не открывается). Тот же приём с фиксированным jobId, что
 * и у чистки: рестарт воркера обновляет расписание, а не дублирует его.
 */
void getQueue(QUEUE.maintenance)
  .add(
    WARM_WEB_TASK,
    { task: WARM_WEB_TASK, at: 0 },
    {
      jobId: `repeat:${WARM_WEB_TASK}`,
      repeat: { every: 4 * 60_000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  )
  .catch((e) => console.error("[queue] не удалось поставить подогрев веба в расписание:", e))

/**
 * Замер аптайма: раз в минуту воркер открывает сайт, /health API и скрипт
 * виджета тем же путём, что пользователь, и кладёт итог в дневные счётчики
 * status_daily (services/status-monitor.ts). Их читает страница /status —
 * она рисует 90-дневные полосы аптайма. Монитор живёт ВНЕ API: когда API
 * лежит, никто изнутри API не запишет его простой — а воркер запишет.
 */
void getQueue(QUEUE.maintenance)
  .add(
    STATUS_PROBE_TASK,
    { task: STATUS_PROBE_TASK, at: 0 },
    {
      jobId: `repeat:${STATUS_PROBE_TASK}`,
      repeat: { every: 60_000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  )
  .catch((e) => console.error("[queue] не удалось поставить замер аптайма в расписание:", e))

/**
 * Продление токенов входа через Instagram: раз в сутки, в 5 утра по Ташкенту.
 * Токен живёт ~60 дней — без продления бот клиента молча замолчал бы в директе.
 */
void getQueue(QUEUE.maintenance)
  .add(
    REFRESH_IG_TOKENS_TASK,
    { task: REFRESH_IG_TOKENS_TASK, at: 0 },
    {
      jobId: `repeat:${REFRESH_IG_TOKENS_TASK}`,
      repeat: { pattern: "0 5 * * *", tz: "Asia/Tashkent" },
    },
  )
  .catch((e) => console.error("[queue] не удалось поставить продление токенов Instagram:", e))

/**
 * Перечитывание Google Таблиц из базы знаний: раз в полчаса. Владелец правит
 * цены и остатки прямо в таблице — агент узнаёт о них без кнопки «Обновить».
 * Неизменившаяся таблица стоит одного запроса к Google и ничего больше.
 */
void getQueue(QUEUE.maintenance)
  .add(
    REFRESH_SHEETS_TASK,
    { task: REFRESH_SHEETS_TASK, at: 0 },
    {
      jobId: `repeat:${REFRESH_SHEETS_TASK}`,
      repeat: { every: SHEET_REFRESH_EVERY_MS },
      removeOnComplete: true,
      removeOnFail: true,
    },
  )
  .catch((e) => console.error("[queue] не удалось поставить сверку Google Таблиц в расписание:", e))

/**
 * Дневная сводка владельцу: 9 утра по Ташкенту — до открытия магазина,
 * с вчерашними цифрами (диалоги, заказы, оценки). Без активности за сутки
 * воркспейс молчит: «вчера: 0» — приучение к спаму.
 */
void getQueue(QUEUE.maintenance)
  .add(
    OWNER_DIGEST_TASK,
    { task: OWNER_DIGEST_TASK, at: 0 },
    {
      jobId: `repeat:${OWNER_DIGEST_TASK}`,
      repeat: { pattern: "0 9 * * *", tz: "Asia/Tashkent" },
    },
  )
  .catch((e) => console.error("[queue] не удалось поставить сводку в расписание:", e))

// Personal Telegram accounts have no webhook — they need a live MTProto
// connection per account, so they are held open by this process rather than
// driven by a queue. Started last: a failure here must not stop the queues.
if (ENABLED_CHANNELS.has("telegram")) {
  startUserbots().catch((e) =>
    console.error("[userbot] start failed:", e instanceof Error ? e.name : "unknown"),
  )
}
