import { QueueEvents, Worker } from "bullmq";
import { QUEUE, getQueue, type MaintenancePayload } from "@replyra/queues";
import { connection } from "../src/redis";
import { processMaintenance } from "../src/workers/maintenance.worker";

// QueueEvents needs its own blocking connection (BullMQ rule).
const events = new QueueEvents(QUEUE.maintenance, {
  connection: connection.duplicate(),
});
await events.waitUntilReady();

const worker = new Worker(QUEUE.maintenance, processMaintenance, { connection });
await worker.waitUntilReady();

const payload: MaintenancePayload = { task: "e2e-ping", at: Date.now() };
const job = await getQueue(QUEUE.maintenance).add("ping", payload);

// waitUntilFinished resolves with the processor's return value.
const result = await job.waitUntilFinished(events, 10_000);

let code = 0;
if (result?.ok === true && result.task === "e2e-ping") {
  console.log("E2E OK:", result);
} else {
  console.error("E2E FAIL:", result);
  code = 1;
}

await worker.close();
await events.close();
await connection.quit();
process.exit(code);
