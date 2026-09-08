import "server-only"

/**
 * Mirror of `next.config.ts`'s `/backend/*` rewrite target default. Keep the
 * two in sync while the proxy topology lasts. Once the web and the API sit on
 * sibling subdomains (replyra.flexart.app / api.replyra.flexart.app), the
 * proxy switches itself off: set `NEXT_PUBLIC_API_URL` to the API domain and
 * `COOKIE_DOMAIN` to their shared parent, and this default stops being used.
 */
const DEFAULT_DIRECT_ORIGIN = "https://62-238-56-253.sslip.io"

const proxyUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

/**
 * API origin for SERVER-side calls (server components, route handlers).
 *
 * Browser code talks to the API through the same-origin `<origin>/backend`
 * proxy (`NEXT_PUBLIC_API_URL`) so the session cookie stays first-party. But a
 * server component runs *inside* the Vercel function (region `fra1`): if it
 * calls that same `/backend` URL, the request bounces back out through the
 * public Vercel edge and proxies to the VPS with a cold TLS handshake — a full
 * round trip measured at ~1.5s. Since the (app) layout does getUser +
 * getPlatformRole and every page does a serverApi() call, that hop dominated
 * post-login latency.
 *
 * The direct equivalent of `<origin>/backend` is the rewrite target itself, so
 * server code hits the VPS straight from the function (fra1 → Helsinki ~30ms):
 *   1. API_ORIGIN / BACKEND_ORIGIN env — explicit override (bare origin).
 *   2. else, if the browser URL is the `/backend` proxy → the rewrite target.
 *   3. else (local dev) → NEXT_PUBLIC_API_URL as-is (http://localhost:3002).
 */
export const SERVER_API_ORIGIN =
  process.env.API_ORIGIN ??
  process.env.BACKEND_ORIGIN ??
  (proxyUrl.endsWith("/backend") ? DEFAULT_DIRECT_ORIGIN : proxyUrl)
