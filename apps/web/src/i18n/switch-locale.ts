import { LOCALE_COOKIE, getPathname, type routing } from "./routing"

/**
 * Смена языка — полной загрузкой страницы, а не клиентским переходом
 * `router.replace(…, { locale })`.
 *
 * Язык живёт в корневом layout (`<html lang>`), а в нём стоит `<script>` темы.
 * При клиентском переходе на другую локаль React рендерит этот layout на
 * клиенте и в dev сыплет в консоль «Encountered a script tag while rendering
 * React component» — скрипт темы в клиентском рендере не выполняется, он
 * нужен только в HTML с сервера. Полная загрузка отдаёт свежий HTML, где
 * скрипт отрабатывает до первой отрисовки, как и при обычном заходе.
 *
 * Куку NEXT_LOCALE (выбор человека, см. routing.ts) пишем здесь же, до
 * перехода. Middleware next-intl тоже переписывает её, когда язык в адресе
 * расходится с кукой, но только на запросах с `Sec-Fetch-Dest: document` —
 * а навигацию, которую перевыпустил сервис-воркер старой версии (public/sw.js
 * до navigation preload), он таким запросом не считает, и выбор не
 * запоминался. Строка запроса и якорь переносятся: на входе в ней ?next=, в
 * кабинете — ?open= открытого диалога, на лендинге — utm-метки и #pricing.
 *
 * `pathname` — из `usePathname()` next-intl, то есть уже без префикса локали.
 */
export function switchLocale(pathname: string, locale: (typeof routing.locales)[number]) {
  const { search, hash } = window.location
  document.cookie = localeCookieString(locale)
  window.location.assign(`${getPathname({ href: pathname, locale })}${search}${hash}`)
}

/** Та же кука, что ставит middleware next-intl (SameSite у неё по умолчанию lax). */
export function localeCookieString(locale: string): string {
  return `${LOCALE_COOKIE.name}=${locale}; path=/; max-age=${LOCALE_COOKIE.maxAge}; samesite=lax`
}
