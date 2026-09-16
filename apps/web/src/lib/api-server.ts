import { treaty } from "@elysiajs/eden"
import type { App } from "@replyra/api"
import { headers } from "next/headers"
import { forwardHeaders } from "./api-forward"
import { SERVER_API_ORIGIN } from "./server-origin"

// Server-side Eden client hits the VPS directly, not the `/backend` proxy —
// see server-origin.ts (the proxy round trip cost ~1.5s per call).
const API_URL = SERVER_API_ORIGIN

/**
 * Server-side Eden client for Next.js server components.
 * Forwards the incoming request's cookies to the API so the auth macro
 * can resolve the session, plus the visitor's address (see api-forward.ts).
 */
export async function serverApi() {
  const heads = await headers()
  const cookie = heads.get("cookie") ?? ""
  return treaty<App>(API_URL, {
    headers: { cookie, ...(await forwardHeaders()) },
  })
}
