import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { isAppPath, stripLocalePrefix } from "./lib/auth-redirect";

const intlMiddleware = createMiddleware(routing);

// better-auth cookie name uses a dot: "linza.session_token" (cookiePrefix: "linza").
const SESSION_COOKIE =
  process.env.SESSION_COOKIE_NAME ?? "linza.session_token";

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Let next-intl handle locale routing first
  const res = intlMiddleware(req);

  // Guard: any /app route requires a session cookie.
  // Strict verification happens server-side in the (app) layout.
  if (
    isAppPath(pathname, routing.locales) &&
    !req.cookies.get(SESSION_COOKIE)?.value
  ) {
    const locale =
      routing.locales.find((l) => pathname.startsWith(`/${l}`)) ??
      routing.defaultLocale;
    const loginUrl = new URL(`/${locale}/login`, req.url);
    // Locale-less path: LoginForm pushes via the next-intl router,
    // which re-adds the locale prefix.
    loginUrl.searchParams.set(
      "next",
      stripLocalePrefix(pathname, routing.locales),
    );
    return NextResponse.redirect(loginUrl);
  }

  return res;
}

// Static literal (not re-exported) — Next.js reads the matcher via static
// analysis of this file, the sole proxy/middleware entry point in Next 16.
export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
