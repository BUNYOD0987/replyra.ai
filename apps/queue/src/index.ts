import { createServer } from "node:http"
import { QUEUE } from "@replyra/queues"
import { Worker } from "bullmq"
import { connection } from "./redis"
import { processIngestion } from "./workers/ingestion.worker"
import { processInstagramInbound } from "./workers/instagram-inbound.worker"
import { makeInstagramOutboundProcessor } from "./workers/instagram-outbound.worker"
import { processMaintenance } from "./workers/maintenance.worker"
import { processTelegramInbound } from "./workers/telegram-inbound.worker"
import { makeOutboundProcessor } from "./workers/telegram-outbound.worker"
import { processWhatsappInbound } from "./workers/whatsapp-inbound.worker"
import { makeWhatsappOutboundProcessor } from "./workers/whatsapp-outbound.worker"

// Outbound workers hold a self-reference so their processors can call
// rateLimit() on a platform 429/throttle. Limiters stay well under each
// platform's burst cap (Telegram ~30 msg/s; Meta Send API is lower).
const outboundWorker: Worker = new Worker(
  QUEUE.telegramOutbound,
  (job) => makeOutboundProcessor(() => outboundWorker)(job),
  { connection, concurrency: 10, limiter: { max: 25, duration: 1000 } },
)

const igOutboundWorker: Worker = new Worker(
  QUEUE.instagramOutbound,
  (job) => makeInstagramOutboundProcessor(() => igOutboundWorker)(job),
  { connection, concurrency: 5, limiter: { max: 10, duration: 1000 } },
)

const waOutboundWorker: Worker = new Worker(
  QUEUE.whatsappOutbound,
  (job) => makeWhatsappOutboundProcessor(() => waOutboundWorker)(job),
  { connection, concurrency: 5, limiter: { max: 10, duration: 1000 } },
)

const workers = [
  new Worker(QUEUE.maintenance, processMaintenance, { connection, concurrency: 4 }),
  new Worker(QUEUE.ingestion, processIngestion, { connection, concurrency: 4 }),
  new Worker(QUEUE.telegramInbound, processTelegramInbound, {
    connection,
    concurrency: 4,
  }),
  outboundWorker,
  new Worker(QUEUE.instagramInbound, processInstagramInbound, {
    connection,
    concurrency: 4,
  }),
  igOutboundWorker,
  new Worker(QUEUE.whatsappInbound, processWhatsappInbound, {
    connection,
    concurrency: 4,
  }),
  waOutboundWorker,
]

for (const w of workers) {
  w.on("failed", (job, err) =>
    console.error(`[queue] ${w.name} job ${job?.id} failed:`, err.message),
  )
  w.on("completed", (job) => console.log(`[queue] ${w.name} job ${job.id} done`))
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
const health = createServer((req, res) => {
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
  await Promise.all(workers.map((w) => w.close())) // waits for active jobs
  await connection.quit()
  process.exit(0)
}
process.on("SIGTERM", shutdown)
process.on("SIGINT", shutdown)

console.log(`🛠  Replyra queue worker up — queues: ${workers.map((w) => w.name).join(", ")}`)
