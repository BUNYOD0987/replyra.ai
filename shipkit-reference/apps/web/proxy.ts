import createMiddleware from "next-intl/middleware"
import { routing } from "./i18n/routing"

// Create the proxy (called middleware in Next.js 15 and earlier)
// This handles:
// - Locale negotiation
// - Redirects and rewrites
// - Alternate links for SEO
export default createMiddleware(routing)

export const config = {
  // Match all pathnames except for:
  // - API routes (/api)
  // - tRPC routes (/trpc)
  // - Next.js internals (/_next, /_vercel)
  // - Static files (contain a dot in the path)
  matcher: ["/((?!api|trpc|_next|_vercel|.*\\..*).*)"],
}
