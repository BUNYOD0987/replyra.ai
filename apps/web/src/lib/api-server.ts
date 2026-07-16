import { treaty } from "@elysiajs/eden"
import type { App } from "@replyra/api"
import { headers } from "next/headers"

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

/**
 * Server-side Eden client for Next.js server components.
 * Forwards the incoming request's cookies to the API so the auth macro
 * can resolve the session.
 */
export async function serverApi() {
  const heads = await headers()
  const cookie = heads.get("cookie") ?? ""
  return treaty<App>(API_URL, {
    headers: { cookie },
  })
}
