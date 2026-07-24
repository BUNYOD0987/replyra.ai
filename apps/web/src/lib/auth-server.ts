import { cookies } from "next/headers"
import { cache } from "react"
import type { PlatformRole } from "./platform-role"
import { SERVER_API_ORIGIN } from "./server-origin"

// Server-side: hit the VPS directly instead of the browser `/backend` proxy —
// see server-origin.ts (the proxy round trip cost ~1.5s per call).
const API_URL = SERVER_API_ORIGIN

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
// cache(): в одном серверном рендере layout И страница зовут getUser — без
// дедупликации это два round-trip'а `/api/auth/get-session` (заметно при
// межконтинентальном линке до API). React cache() держит один промис на запрос.
export const getUser = cache(async (): Promise<SessionUser | null> => {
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
})

/**
 * Роль текущего пользователя на платформе. Спрашивает API (`/admin/me`), где
 * живёт источник истины (ADMIN_EMAILS + platform_admins). null — если не залогинен,
 * ошибка, или обычный пользователь.
 */
// cache(): бьётся в БД (`/admin/me`) на каждую навигацию; дедуп в пределах
// одного рендера — и параллелится с getUser в layout (см. Promise.all там).
export const getPlatformRole = cache(async (): Promise<PlatformRole> => {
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
})

/** Resolve current user, throwing a redirect target if not authenticated. */
export async function requireUser(redirectTo?: string): Promise<SessionUser> {
  const user = await getUser()
  if (!user) {
    const loginUrl = redirectTo ?? "/login"
    throw { __redirect: loginUrl }
  }
  return user
}
