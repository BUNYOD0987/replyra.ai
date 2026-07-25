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
// Typed as a bare `Elysia` (no routes) on purpose. Bull Board's plugin generics
// vary across @bull-board/elysia versions, and typing this `any` poisons the
// whole `App` chain in src/index.ts — `.use(any)` collapses `typeof app`, and
// every Eden treaty call in apps/web degrades to an untyped union (49 TS
// errors). The board is a server-rendered dashboard; its routes must not be
// part of the public App type at all, so the casts below erase them.
let adminBoard: Elysia = new Elysia()

try {
  const { createBullBoard } = await import("@bull-board/api")
  const { BullMQAdapter } = await import("@bull-board/api/bullMQAdapter")
  const { ElysiaAdapter } = await import("@bull-board/elysia")
  const { getQueue, QUEUE } = await import("@replyra/queues")

  // basePath — это путь, по которому доску видит БРАУЗЕР, а prefix — путь
  // внутри самого API. Пока домена нет, браузер ходит в API через rewrite
  // Vercel (/backend/*), и жёсткий basePath «/admin/queues» заставлял
  // страницу запрашивать свои стили и скрипты по адресу без /backend — они
  // уходили в Next.js, отдавали 404, и доска открывалась голым HTML без
  // единого стиля. Берём префикс из публичного адреса API: появится домен —
  // pathname станет пустым, и всё вернётся к «/admin/queues» само.
  const publicPrefix = (() => {
    try {
      return new URL(process.env.API_PUBLIC_URL ?? "").pathname.replace(/\/+$/, "")
    } catch {
      return ""
    }
  })()

  const serverAdapter = new ElysiaAdapter({
    prefix: "/admin/queues",
    basePath: `${publicPrefix}/admin/queues`,
  })

  // EVERY queue, not just the two housekeeping ones. This board is the
  // documented answer to "the bot didn't answer" — and it did not contain a
  // single queue that carries a customer message, so the one question it
  // exists to answer was the one it could not.
  createBullBoard({
    queues: Object.values(QUEUE).map((name) => new BullMQAdapter(getQueue(name))),
    serverAdapter,
  })

  // registerPlugin() is async in @bull-board/elysia@8.
  adminBoard = (await serverAdapter.registerPlugin()) as unknown as Elysia
  console.log("✅ Bull Board loaded at /admin/queues")
} catch (err) {
  console.warn("⚠️  Bull Board disabled:", (err as Error).message)
  // Fallback: serve 503 on /admin/queues so the path doesn't 404.
  adminBoard = new Elysia().get("/admin/queues", ({ set }) => {
    set.status = 503
    return { error: "Bull Board unavailable" }
  }) as unknown as Elysia
}

export { adminBoard }
