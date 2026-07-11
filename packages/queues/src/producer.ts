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

/**
 * Graceful-shutdown hook for the producer side. `Queue.close()` never quits a
 * connection passed in as an ioredis instance (BullMQ marks it `shared`), so
 * the explicit `producerConnection.quit()` here is what actually releases the
 * socket. Safe to call when the lazy connection never opened: ioredis resolves
 * quit() immediately for a never-connected client.
 */
export async function closeQueues(): Promise<void> {
  const open = [...queues.values()];
  queues.clear();
  await Promise.all(open.map((q) => q.close()));
  if (producerConnection.status !== "end") {
    await producerConnection.quit();
  }
}
