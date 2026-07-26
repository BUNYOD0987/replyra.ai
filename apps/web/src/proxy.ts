import createMiddleware from "next-intl/middleware"
import { type NextRequest, NextResponse } from "next/server"
import { routing } from "./i18n/routing"
import { isAppPath, stripLocalePrefix } from "./lib/auth-redirect"

const intlMiddleware = createMiddleware(routing)

// better-auth cookie name uses a dot: "replyra.session_token" (cookiePrefix: "replyra").
// NOTE: SESSION_COOKIE_NAME in .env is a legacy value and does NOT match the
// cookie better-auth actually sets (it's controlled by `cookiePrefix` in
// lib/auth.ts). Always check the real cookie name here, not the env var.
const SESSION_COOKIE = "replyra.session_token"

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Let next-intl handle locale routing first
  const res = intlMiddleware(req)

  // Guard: any /app route requires a session cookie.
  // Strict verification happens server-side in the (app) layout.
  if (isAppPath(pathname, routing.locales) && !req.cookies.get(SESSION_COOKIE)?.value) {
    const locale =
      routing.locales.find((l) => pathname.startsWith(`/${l}`)) ?? routing.defaultLocale
    const loginUrl = new URL(`/${locale}/login`, req.url)
    // Locale-less path: LoginForm pushes via the next-intl router,
    // which re-adds the locale prefix.
    loginUrl.searchParams.set("next", stripLocalePrefix(pathname, routing.locales))
    return NextResponse.redirect(loginUrl)
  }

  // Путь для страницы 404: она рендерится ВНЕ сегмента [locale], провайдера
  // переводов там нет, а заголовков с исходным адресом Next больше не отдаёт.
  // Без этого «не найдено» показывалось по-узбекски и человеку, пришедшему на
  // /ru/... — то есть на не своём языке в момент, когда он и так растерян.
  res.headers.set("x-replyra-path", pathname)
  return res
}

// Static literal (not re-exported) — Next.js reads the matcher via static
// analysis of this file, the sole proxy/middleware entry point in Next 16.
export const config = {
  // "backend" исключён: это прокси-префикс к API (rewrite в next.config.ts) —
  // иначе intl-middleware редиректил бы /backend/* на /ru/backend/*.
  matcher: ["/((?!api|backend|_next|_vercel|.*\\..*).*)"],
}
