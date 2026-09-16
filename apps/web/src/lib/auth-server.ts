import { routing } from "@/i18n/routing"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { cache } from "react"
import { forwardHeaders } from "./api-forward"
import { loginPath } from "./auth-redirect"
import type { PlatformRole } from "./platform-role"
import { SERVER_API_ORIGIN } from "./server-origin"
import { findSessionCookie } from "./session-cookie"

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
  const cookie = findSessionCookie((n) => store.get(n))
  if (!cookie) return null

  try {
    const res = await fetch(`${API_URL}/api/auth/get-session`, {
      headers: { cookie: `${cookie.name}=${cookie.value}`, ...(await forwardHeaders()) },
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
 * На вход — с возвратом на текущую страницу кабинета.
 *
 * Сюда приходят, когда кука есть, но сессии за ней нет (протухла, битая,
 * отозвана): гард в proxy такую куку пропускает, и выставляют уже layout и
 * страницы. Раньше они писали голый `/login`, и `?next=` терялся. Звать
 * отовсюду именно эту функцию: layout и страница рендерятся параллельно, и
 * чей redirect сработает первым, заранее не известно — адрес обязан совпадать.
 */
export async function redirectToLogin(locale: string): Promise<never> {
  const pathname = (await headers()).get("x-replyra-path")
  redirect(loginPath(locale, pathname, routing.locales))
}

/**
 * Роль текущего пользователя на платформе. Спрашивает API (`/admin/me`), где
 * живёт источник истины (ADMIN_EMAILS + platform_admins). null — если не залогинен,
 * ошибка, или обычный пользователь.
 */
// cache(): бьётся в БД (`/admin/me`) на каждую навигацию; дедуп в пределах
// одного рендера — и параллелится с getUser в layout (см. Promise.all там).
export const getPlatformRole = cache(async (): Promise<PlatformRole> => {
  const store = await cookies()
  const cookie = findSessionCookie((n) => store.get(n))
  if (!cookie) return null
  try {
    const res = await fetch(`${API_URL}/admin/me`, {
      headers: { cookie: `${cookie.name}=${cookie.value}`, ...(await forwardHeaders()) },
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
