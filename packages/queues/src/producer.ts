import { Queue } from "bullmq";
import { producerConnection } from "./connection";
import type { QueueName } from "./names";

/** Default job retry/retention policy applied to every enqueued job. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential" as const, delay: 2000 },
  removeOnComplete: { age: 86400 },
  removeOnFail: false,
};

const queues = new Map<QueueName, Queue>();

/** Memoized producer for a queue. Reuses one Queue instance per name. */
export function getQueue(name: QueueName): Queue {
  let q = queues.get(name);
  if (!q) {
    q = new Queue(name, {
      connection: producerConnection,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    queues.set(name, q);
  }
  return q;
}
