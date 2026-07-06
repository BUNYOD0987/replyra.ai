import { Worker } from "bullmq";
import { QUEUE } from "@linza/queues";
import { connection } from "./redis";
import { processIngestion } from "./workers/ingestion.worker";
import { processMaintenance } from "./workers/maintenance.worker";
import { processTelegramInbound } from "./workers/telegram-inbound.worker";
import { makeOutboundProcessor } from "./workers/telegram-outbound.worker";

// Outbound worker holds a self-reference so its processor can call rateLimit()
// on a Telegram 429. Global limiter caps us well under Telegram's 30 msg/s.
const outboundWorker: Worker = new Worker(
  QUEUE.telegramOutbound,
  (job) => makeOutboundProcessor(() => outboundWorker)(job),
  { connection, concurrency: 10, limiter: { max: 25, duration: 1000 } },
);

const workers = [
  new Worker(QUEUE.maintenance, processMaintenance, { connection, concurrency: 4 }),
  new Worker(QUEUE.ingestion, processIngestion, { connection, concurrency: 4 }),
  new Worker(QUEUE.telegramInbound, processTelegramInbound, {
    connection,
    concurrency: 4,
  }),
  outboundWorker,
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
  `🛠  Linza queue worker up — queues: ${workers.map((w) => w.name).join(", ")}`,
);
