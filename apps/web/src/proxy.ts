import createMiddleware from "next-intl/middleware"
import { type NextRequest, NextResponse } from "next/server"
import { routing } from "./i18n/routing"
import { isAppPath, loginPath } from "./lib/auth-redirect"
import { buildCsp, makeNonce } from "./lib/csp"
import { legacyRedirectTarget } from "./lib/legacy-host"
import { findSessionCookie } from "./lib/session-cookie"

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

// Имя куки сессии живёт в lib/session-cookie.ts: их несколько, потому что
// better-auth сам добавляет префикс __Secure- на https. NOTE:
// SESSION_COOKIE_NAME в .env — legacy и НЕ совпадает с тем, что better-auth
// реально ставит (это решает `cookiePrefix` в lib/auth.ts).

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Старый адрес прода уводим на домен раньше всего остального: там живой
  // лендинг, но мёртвый кабинет — кука и CORS теперь принадлежат домену.
  const legacy = legacyRedirectTarget(req.headers.get("host"), new URL(req.url))
  if (legacy) return NextResponse.redirect(legacy, 308)

  const nonce = makeNonce()
  const csp = buildCsp({ nonce, dev: DEV, apiUrl: process.env.NEXT_PUBLIC_API_URL })
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set("x-nonce", nonce)
  requestHeaders.set("content-security-policy", csp)
  // Исходный путь — рендереру: у серверного layout кабинета своего pathname
  // нет, а при протухшей сессии он обязан вернуть на вход с тем же `?next=`,
  // что и гард ниже (lib/auth-server.ts → redirectToLogin). Ставим сами,
  // поверх любого пришедшего снаружи значения.
  requestHeaders.set("x-replyra-path", pathname)

  // Let next-intl handle locale routing first
  const res = intlMiddleware(req)

  // Guard: any /app route requires a session cookie.
  // Strict verification happens server-side in the (app) layout.
  if (isAppPath(pathname, routing.locales) && !findSessionCookie((n) => req.cookies.get(n))) {
    const locale =
      routing.locales.find((l) => pathname.startsWith(`/${l}`)) ?? routing.defaultLocale
    return NextResponse.redirect(new URL(loginPath(locale, pathname, routing.locales), req.url))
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
