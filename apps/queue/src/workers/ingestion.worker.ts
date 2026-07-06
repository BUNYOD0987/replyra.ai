import type { Job } from "bullmq";
import { ingestionPayload } from "@linza/queues";

/** Stub until Phase 6 (RAG): parse → chunk → embed → store. */
export async function processIngestion(job: Job): Promise<{ ok: true }> {
  const data = ingestionPayload.parse(job.data);
  console.log(
    `[ingestion] received source=${data.sourceId} ws=${data.workspaceId} (stub)`,
  );
  return { ok: true };
}
