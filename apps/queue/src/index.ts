import { Worker } from "bullmq";
import { QUEUE } from "@linza/queues";
import { connection } from "./redis";
import { processIngestion } from "./workers/ingestion.worker";
import { processMaintenance } from "./workers/maintenance.worker";

const workers = [
  new Worker(QUEUE.maintenance, processMaintenance, { connection, concurrency: 4 }),
  new Worker(QUEUE.ingestion, processIngestion, { connection, concurrency: 4 }),
  // telegram-outbound — Phase 5.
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
