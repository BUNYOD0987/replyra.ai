import { cookies } from "next/headers"

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

export type SessionUser = {
  id: string
  email: string
  name: string
  image: string | null
  emailVerified: boolean
}

/**
 * Server-side session resolver for Next.js server components / route handlers.
 * Forwards the browser's session cookie to the better-auth API `/api/auth/get-session`.
 * Returns null if not authenticated.
 */
export async function getUser(): Promise<SessionUser | null> {
  const store = await cookies()
  // better-auth cookie name uses a dot: "replyra.session_token" (cookiePrefix: "replyra").
  const cookie = store.get("replyra.session_token") ?? store.get("better-auth.session_token")
  if (!cookie) return null

  try {
    const res = await fetch(`${API_URL}/api/auth/get-session`, {
      headers: { cookie: `${cookie.name}=${cookie.value}` },
      cache: "no-store",
    })
    if (!res.ok) return null
    const data = await res.json()
    return data?.user ?? null
  } catch {
    return null
  }
}

/**
 * Whether the signed-in user is a platform admin. Asks the API (which owns the
 * ADMIN_EMAILS list) — the web never sees that env, so this is the one source
 * of truth. Returns false when signed out or on any error.
 */
export async function isAdminServer(): Promise<boolean> {
  const store = await cookies()
  const cookie = store.get("replyra.session_token") ?? store.get("better-auth.session_token")
  if (!cookie) return false
  try {
    const res = await fetch(`${API_URL}/admin/me`, {
      headers: { cookie: `${cookie.name}=${cookie.value}` },
      cache: "no-store",
    })
    if (!res.ok) return false
    const data = await res.json()
    return Boolean(data?.isAdmin)
  } catch {
    return false
  }
}

/** Resolve current user, throwing a redirect target if not authenticated. */
export async function requireUser(redirectTo?: string): Promise<SessionUser> {
  const user = await getUser()
  if (!user) {
    const loginUrl = redirectTo ?? "/login"
    throw { __redirect: loginUrl }
  }
  return user
}
