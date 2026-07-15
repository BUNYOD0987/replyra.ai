import { getQueue, QUEUE, type MaintenancePayload } from "@replyra/queues";

/** Enqueue a health/ping job. Returns the job id. */
export async function enqueueMaintenance(task: string): Promise<string> {
  const payload: MaintenancePayload = { task, at: Date.now() };
  const job = await getQueue(QUEUE.maintenance).add("ping", payload);
  if (!job.id) throw new Error("queue did not assign a job id");
  return job.id;
}
