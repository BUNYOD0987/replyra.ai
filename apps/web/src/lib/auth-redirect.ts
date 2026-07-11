/**
 * Pure route/redirect helpers shared by the edge middleware (src/proxy.ts)
 * and the login form. No Next.js imports — unit-testable with `bun test`.
 */

export const DEFAULT_AFTER_LOGIN = "/app/dashboard";

/** True for locale-prefixed protected app routes: /{locale}/app[/...]. */
export function isAppPath(
  pathname: string,
  locales: readonly string[],
): boolean {
  return locales.some(
    (l) => pathname === `/${l}/app` || pathname.startsWith(`/${l}/app/`),
  );
}

/** "/uz/app/agents" -> "/app/agents"; "/ru" -> "/"; passthrough otherwise. */
export function stripLocalePrefix(
  pathname: string,
  locales: readonly string[],
): string {
  for (const l of locales) {
    if (pathname === `/${l}`) return "/";
    if (pathname.startsWith(`/${l}/`)) return pathname.slice(l.length + 1);
  }
  return pathname;
}

/**
 * Validate a `?next=` value against open redirects.
 * Must be a same-origin absolute path: starts with "/", but not "//" or "/\"
 * (both are treated as protocol-relative URLs by browsers).
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return DEFAULT_AFTER_LOGIN;
  if (raw[1] === "/" || raw[1] === "\\") return DEFAULT_AFTER_LOGIN;
  return raw;
}
