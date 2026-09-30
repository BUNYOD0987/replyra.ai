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
 * `path` — с префиксом локали (`/ru/app/dashboard`) и, если была, строкой
 * запроса: `?open=` у диалога из оповещения в Telegram, `?agentId=` у
 * сценариев, `?plan=` у оплаты. Без неё после входа открывался общий список,
 * а не тот диалог, где ждёт клиент. `next` — без префикса локали: форма входа
 * переходит через роутер next-intl, который добавит локаль сам.
 * Не страница кабинета или путь неизвестен — вход без `next`.
 */
export function loginPath(
  locale: string,
  path: string | null | undefined,
  locales: readonly string[],
): string {
  const base = `/${locale}/login`
  if (!path) return base
  const q = path.indexOf("?")
  const pathname = q === -1 ? path : path.slice(0, q)
  const search = q === -1 ? "" : path.slice(q)
  if (!isAppPath(pathname, locales)) return base
  const next = stripLocalePrefix(pathname, locales) + (search === "?" ? "" : search)
  return `${base}?${new URLSearchParams({ next })}`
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

/**
 * Куда вести после входа — без префикса локали.
 *
 * Сами мы кладём в `?next=` путь без локали (см. loginPath), но ссылка могла
 * прийти и собранной руками: `/ru/login?next=/ru/app/billing`. Роутер next-intl
 * такой путь не распознаёт и дописывает локаль ещё раз — `/uz/ru/app/billing`,
 * то есть 404, а если язык на форме переключили, человек в любом случае
 * ждёт кабинет на выбранном языке. Поэтому префикс снимаем: локаль добавит
 * роутер — ту, на которой открыта форма.
 */
export function nextAfterLogin(raw: string | null | undefined, locales: readonly string[]): string {
  const next = safeNextPath(raw)
  const q = next.search(/[?#]/)
  const pathname = q === -1 ? next : next.slice(0, q)
  const stripped = stripLocalePrefix(pathname, locales)
  if (stripped === pathname) return next
  // Проверяем ещё раз: `/ru//evil.com` без локали — уже protocol-relative.
  return safeNextPath(stripped + (q === -1 ? "" : next.slice(q)))
}
