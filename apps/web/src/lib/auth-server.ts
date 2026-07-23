import { cookies } from "next/headers"
import type { PlatformRole } from "./platform-role"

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
 * Роль текущего пользователя на платформе. Спрашивает API (`/admin/me`), где
 * живёт источник истины (ADMIN_EMAILS + platform_admins). null — если не залогинен,
 * ошибка, или обычный пользователь.
 */
export async function getPlatformRole(): Promise<PlatformRole> {
  const store = await cookies()
  const cookie = store.get("replyra.session_token") ?? store.get("better-auth.session_token")
  if (!cookie) return null
  try {
    const res = await fetch(`${API_URL}/admin/me`, {
      headers: { cookie: `${cookie.name}=${cookie.value}` },
      cache: "no-store",
    })
    if (!res.ok) return null
    const data = await res.json()
    return (data?.role ?? null) as PlatformRole
  } catch {
    return null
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
