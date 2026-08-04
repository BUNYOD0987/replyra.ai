import createMiddleware from "next-intl/middleware"
import { type NextRequest, NextResponse } from "next/server"
import { routing } from "./i18n/routing"
import { isAppPath, stripLocalePrefix } from "./lib/auth-redirect"
import { buildCsp, makeNonce } from "./lib/csp"

const intlMiddleware = createMiddleware(routing)

const DEV = process.env.NODE_ENV !== "production"

/**
 * Прокинуть изменённые заголовки ЗАПРОСА дальше, в рендерер.
 *
 * Nonce обязан попасть в запрос, а не только в ответ: Next читает CSP из
 * заголовков входящего запроса, достаёт оттуда nonce и проставляет его своим
 * инлайновым `<script>`. Обычно это делает `NextResponse.next({ request })`,
 * но ответ здесь уже собрал next-intl — со своим rewrite на локаль, — и
 * пересоздавать его значило бы потерять маршрутизацию. Поэтому дописываем те
 * же служебные заголовки, которые `NextResponse.next` выставил бы сам.
 */
function forwardRequestHeaders(res: NextResponse, headers: Headers): NextResponse {
  res.headers.set("x-middleware-override-headers", [...headers.keys()].join(","))
  for (const [key, value] of headers) {
    res.headers.set(`x-middleware-request-${key}`, value)
  }
  return res
}

// better-auth cookie name uses a dot: "replyra.session_token" (cookiePrefix: "replyra").
// NOTE: SESSION_COOKIE_NAME in .env is a legacy value and does NOT match the
// cookie better-auth actually sets (it's controlled by `cookiePrefix` in
// lib/auth.ts). Always check the real cookie name here, not the env var.
const SESSION_COOKIE = "replyra.session_token"

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  const nonce = makeNonce()
  const csp = buildCsp({ nonce, dev: DEV, apiUrl: process.env.NEXT_PUBLIC_API_URL })
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set("x-nonce", nonce)
  requestHeaders.set("content-security-policy", csp)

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
  res.headers.set("content-security-policy", csp)
  return forwardRequestHeaders(res, requestHeaders)
}

// Static literal (not re-exported) — Next.js reads the matcher via static
// analysis of this file, the sole proxy/middleware entry point in Next 16.
export const config = {
  // "backend" исключён: это прокси-префикс к API (rewrite в next.config.ts) —
  // иначе intl-middleware редиректил бы /backend/* на /ru/backend/*.
  matcher: ["/((?!api|backend|_next|_vercel|.*\\..*).*)"],
}
