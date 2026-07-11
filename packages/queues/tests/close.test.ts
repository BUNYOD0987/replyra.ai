import { expect, test } from "bun:test";
// Requires a local Redis (docker compose up -d redis).
import { QUEUE, closeQueues, getQueue, producerConnection } from "../src";

test("closeQueues closes memoized queues and quits the shared producer connection", async () => {
  const q = getQueue(QUEUE.maintenance);
  expect(getQueue(QUEUE.maintenance)).toBe(q); // memoized
  await q.waitUntilReady();
  expect(producerConnection.status).toBe("ready");

  await closeQueues();

  if (producerConnection.status !== "end") {
    // ioredis flips to "end" on the close event just after quit() resolves.
    await new Promise<void>((resolve) => producerConnection.once("end", resolve));
  }
  expect(producerConnection.status).toBe("end");

  // Idempotent: a second call must not throw on the already-ended connection.
  await closeQueues();
});
