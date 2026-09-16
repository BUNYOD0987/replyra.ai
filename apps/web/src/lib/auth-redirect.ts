/**
 * Pure route/redirect helpers shared by the edge middleware (src/proxy.ts)
 * and the login form. No Next.js imports — unit-testable with `bun test`.
 */

export const DEFAULT_AFTER_LOGIN = "/app/dashboard"

/** True for locale-prefixed protected app routes: /{locale}/app[/...]. */
export function isAppPath(pathname: string, locales: readonly string[]): boolean {
  return locales.some((l) => pathname === `/${l}/app` || pathname.startsWith(`/${l}/app/`))
}

/** "/uz/app/agents" -> "/app/agents"; "/ru" -> "/"; passthrough otherwise. */
export function stripLocalePrefix(pathname: string, locales: readonly string[]): string {
  for (const l of locales) {
    if (pathname === `/${l}`) return "/"
    if (pathname.startsWith(`/${l}/`)) return pathname.slice(l.length + 1)
  }
  return pathname
}

/**
 * Адрес формы входа с возвратом туда, откуда человека выставили.
 *
 * Один построитель на все места, где кабинет отправляет на вход. Раньше их
 * было два с разными адресами: proxy (нет куки) добавлял `?next=`, а layout
 * кабинета (кука есть, но сессия протухла или битая) — нет. Второй случай
 * как раз самый частый: человек вернулся к вкладке через неделю, вошёл и
 * оказался на панели вместо диалога, который открывал.
 *
 * `pathname` — с префиксом локали (`/ru/app/dashboard`); `next` без него:
 * форма входа переходит через роутер next-intl, который добавит локаль сам.
 * Не страница кабинета или путь неизвестен — вход без `next`.
 */
export function loginPath(
  locale: string,
  pathname: string | null | undefined,
  locales: readonly string[],
): string {
  const base = `/${locale}/login`
  if (!pathname || !isAppPath(pathname, locales)) return base
  return `${base}?${new URLSearchParams({ next: stripLocalePrefix(pathname, locales) })}`
}

/**
 * Validate a `?next=` value against open redirects.
 * Must be a same-origin absolute path: starts with "/", but not "//" or "/\"
 * (both are treated as protocol-relative URLs by browsers).
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return DEFAULT_AFTER_LOGIN
  if (raw[1] === "/" || raw[1] === "\\") return DEFAULT_AFTER_LOGIN
  return raw
}
