import type { Job } from "bullmq";
import { maintenancePayload, type MaintenancePayload } from "@replyra/queues";

/** Ping/health processor. Echoes the task name — used by the e2e test. */
export async function processMaintenance(
  job: Job,
): Promise<{ ok: true; task: string }> {
  const data: MaintenancePayload = maintenancePayload.parse(job.data);
  // Real maintenance jobs are added as needed; for now this is a health echo.
  return { ok: true, task: data.task };
}
