import { routing } from "@/i18n/routing"
import { loginPath } from "./auth-redirect"

/**
 * «Сессия кончилась» в браузере: сигнал от клиента API и адрес входа.
 *
 * Сигнал — событие на window: его шлёт lib/api.ts на любой 401, а слушает
 * SessionExpiredNotice в оболочке кабинета. На публичных страницах слушателя
 * нет, и событие просто никто не ловит.
 */
export const SESSION_EXPIRED_EVENT = "replyra:session-expired"

export function reportSessionExpired() {
  if (typeof window === "undefined") return
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
}

/**
 * Вход с возвратом на текущую страницу — с её строкой запроса (`?open=`
 * открытого диалога). Тот же построитель, что у proxy и layout кабинета.
 */
export function currentLoginPath(): string {
  const { pathname, search } = window.location
  const locale = routing.locales.find((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))
  return loginPath(locale ?? routing.defaultLocale, pathname + search, routing.locales)
}
