import { Worker } from "bullmq";
import { QUEUE } from "@replyra/queues";
import { connection } from "./redis";
import { processIngestion } from "./workers/ingestion.worker";
import { processMaintenance } from "./workers/maintenance.worker";
import { processTelegramInbound } from "./workers/telegram-inbound.worker";
import { makeOutboundProcessor } from "./workers/telegram-outbound.worker";
import { processInstagramInbound } from "./workers/instagram-inbound.worker";
import { makeInstagramOutboundProcessor } from "./workers/instagram-outbound.worker";
import { processWhatsappInbound } from "./workers/whatsapp-inbound.worker";
import { makeWhatsappOutboundProcessor } from "./workers/whatsapp-outbound.worker";

// Outbound workers hold a self-reference so their processors can call
// rateLimit() on a platform 429/throttle. Limiters stay well under each
// platform's burst cap (Telegram ~30 msg/s; Meta Send API is lower).
const outboundWorker: Worker = new Worker(
  QUEUE.telegramOutbound,
  (job) => makeOutboundProcessor(() => outboundWorker)(job),
  { connection, concurrency: 10, limiter: { max: 25, duration: 1000 } },
);

const igOutboundWorker: Worker = new Worker(
  QUEUE.instagramOutbound,
  (job) => makeInstagramOutboundProcessor(() => igOutboundWorker)(job),
  { connection, concurrency: 5, limiter: { max: 10, duration: 1000 } },
);

const waOutboundWorker: Worker = new Worker(
  QUEUE.whatsappOutbound,
  (job) => makeWhatsappOutboundProcessor(() => waOutboundWorker)(job),
  { connection, concurrency: 5, limiter: { max: 10, duration: 1000 } },
);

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
];

for (const w of workers) {
  w.on("failed", (job, err) =>
    console.error(`[queue] ${w.name} job ${job?.id} failed:`, err.message),
  );
  w.on("completed", (job) => console.log(`[queue] ${w.name} job ${job.id} done`));
}

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("[queue] shutting down — waiting for active jobs…");
  await Promise.all(workers.map((w) => w.close())); // waits for active jobs
  await connection.quit();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

console.log(
  `🛠  Replyra queue worker up — queues: ${workers.map((w) => w.name).join(", ")}`,
);
