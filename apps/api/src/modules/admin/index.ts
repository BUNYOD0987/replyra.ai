import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ElysiaAdapter } from "@bull-board/elysia";
import { getQueue, QUEUE } from "@linza/queues";

/**
 * Bull Board dashboard mounted under `/admin/queues`.
 *
 * NOTE: access control is NOT here — it is a global `onRequest` guard on the
 * root app (see src/index.ts) that gates the `/admin/queues` path prefix by
 * `ADMIN_EMAILS`. Bull Board registers its own scoped routes, so guarding at
 * the root request boundary is the reliable place.
 */
const serverAdapter = new ElysiaAdapter({
  prefix: "/admin/queues",
  basePath: "/admin/queues",
});

createBullBoard({
  queues: [
    new BullMQAdapter(getQueue(QUEUE.maintenance)),
    new BullMQAdapter(getQueue(QUEUE.ingestion)),
  ],
  serverAdapter,
});

// registerPlugin() is async in @bull-board/elysia@8 — await the built plugin.
export const adminBoard = await serverAdapter.registerPlugin();
