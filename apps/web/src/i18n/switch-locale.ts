import { getPathname, type routing } from "./routing"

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
 * Кука NEXT_LOCALE (выбор человека, см. routing.ts) при этом не теряется:
 * её переписывает middleware next-intl, когда язык в адресе расходится с
 * кукой. Строка запроса и якорь переносятся: на входе в ней ?next=, в
 * кабинете — ?open= открытого диалога, на лендинге — utm-метки и #pricing.
 *
 * `pathname` — из `usePathname()` next-intl, то есть уже без префикса локали.
 */
export function switchLocale(pathname: string, locale: (typeof routing.locales)[number]) {
  const { search, hash } = window.location
  window.location.assign(`${getPathname({ href: pathname, locale })}${search}${hash}`)
}
