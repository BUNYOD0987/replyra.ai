import "server-only"
import { cache } from "react"
import { SERVER_API_ORIGIN } from "./server-origin"
import { SIGNUP_STATUS_PATH, isSignupOpen } from "./signup-status"

/**
 * Открыта ли регистрация — на время рендера страницы.
 *
 * Флаг SIGNUPS_CLOSED живёт только в окружении API. Пока сайт о нём не знал,
 * все «Начать бесплатно» вели на обычную форму, и о закрытии человек узнавал,
 * уже заполнив её. Второй флаг в Vercel разъехался бы с первым при первом же
 * переключении — владелец открывает регистрацию одной переменной в
 * .env.deploy, поэтому сайт спрашивает у API.
 *
 * Спрашивают все публичные страницы (шапка с кнопкой есть везде), а флаг
 * меняется редким решением владельца: ответ кэшируется на минуту (Data Cache
 * Next), и к API уходит не больше запроса в минуту. Недоступен API — страница
 * не ждёт дольше секунды с небольшим и рисуется как раньше (см. isSignupOpen).
 * cache() — один запрос на рендер: шапку и страницу рисуют разные компоненты.
 */
export const signupsOpen = cache(async (): Promise<boolean> => {
  try {
    const res = await fetch(`${SERVER_API_ORIGIN}${SIGNUP_STATUS_PATH}`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(1500),
    })
    return isSignupOpen(res.ok ? await res.json() : null)
  } catch {
    return isSignupOpen(null)
  }
})
