import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME ?? "linza_session";

export default function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Let next-intl handle locale routing first
  const res = intlMiddleware(req);

  // Guard: any /app route requires a session cookie.
  // Strict verification happens server-side in the (app) layout.
  const isAppRoute = routing.locales.some(
    (l) => pathname === `/${l}/app` || pathname.startsWith(`/${l}/app/`)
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
