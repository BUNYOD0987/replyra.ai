import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

// better-auth cookie name uses a dot: "linza.session_token" (cookiePrefix: "linza").
// NOTE: SESSION_COOKIE_NAME in .env is a legacy value and does NOT match the
// cookie better-auth actually sets (it's controlled by `cookiePrefix` in
// lib/auth.ts). Always check the real cookie name here, not the env var.
const SESSION_COOKIE = "linza.session_token";

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Let next-intl handle locale routing first
  const res = intlMiddleware(req);

  // Guard: any /app route requires a session cookie.
  // Strict verification happens server-side in the (app) layout.
  const isAppRoute = routing.locales.some(
    (l) => pathname === `/${l}/app` || pathname.startsWith(`/${l}/app/`),
  );

  if (isAppRoute && !req.cookies.get(SESSION_COOKIE)?.value) {
    const locale =
      routing.locales.find((l) => pathname.startsWith(`/${l}`)) ??
      routing.defaultLocale;
    const loginUrl = new URL(`/${locale}/login`, req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return res;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
