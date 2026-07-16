import { Elysia } from "elysia"

/**
 * Bull Board dashboard mounted under `/admin/queues`.
 *
 * NOTE: access control is NOT here — it is a global `onRequest` guard on the
 * root app (see src/index.ts) that gates the `/admin/queues` path prefix by
 * `ADMIN_EMAILS`. Bull Board registers its own scoped routes, so guarding at
 * the root request boundary is the reliable place.
 *
 * Bull Board is loaded lazily — if the import fails (e.g. ESM/CJS interop
 * issue on some runtimes), the API still starts and serves a 503 on the admin
 * path instead of crashing the whole server.
 */
// Bull Board's registerPlugin() returns an Elysia plugin whose generic
// params (path prefix, decorators) vary across @bull-board/elysia versions and
// don't line up with the base Elysia type. `any` is intentional here.
// biome-ignore lint/suspicious/noExplicitAny: cross-version plugin type mismatch
let adminBoard: any = new Elysia()

try {
  const { createBullBoard } = await import("@bull-board/api")
  const { BullMQAdapter } = await import("@bull-board/api/bullMQAdapter")
  const { ElysiaAdapter } = await import("@bull-board/elysia")
  const { getQueue, QUEUE } = await import("@replyra/queues")

  const serverAdapter = new ElysiaAdapter({
    prefix: "/admin/queues",
    basePath: "/admin/queues",
  })

  createBullBoard({
    queues: [
      new BullMQAdapter(getQueue(QUEUE.maintenance)),
      new BullMQAdapter(getQueue(QUEUE.ingestion)),
    ],
    serverAdapter,
  })

  // registerPlugin() is async in @bull-board/elysia@8.
  adminBoard = await serverAdapter.registerPlugin()
  console.log("✅ Bull Board loaded at /admin/queues")
} catch (err) {
  console.warn("⚠️  Bull Board disabled:", (err as Error).message)
  // Fallback: serve 503 on /admin/queues so the path doesn't 404.
  adminBoard = new Elysia().get("/admin/queues", ({ set }) => {
    set.status = 503
    return { error: "Bull Board unavailable" }
  })
}

export { adminBoard }
