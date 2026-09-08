/**
 * Имена куки сессии better-auth — все варианты, которые он реально ставит.
 *
 * better-auth сам добавляет префикс `__Secure-`, когда считает соединение
 * защищённым (baseURL на https). До переезда на домен `API_URL` не задавался
 * осознанно — rewrite срезал `/backend`, и baseURL оставался
 * `http://localhost:3002`, — поэтому кука приходила без префикса, и всюду
 * было зашито одно имя `replyra.session_token`.
 *
 * 08.09 API получил домен и https-baseURL, better-auth переименовал куку в
 * `__Secure-replyra.session_token` — и гарды перестали её видеть. Симптом был
 * обманчивый: вход отдавал 200, кука в браузере жила, `get-session` возвращал
 * сессию, но каждый переход в кабинет разворачивало на /login. Ни один тест
 * этого не поймал: имя куки было константой, а не тем, что приходит с API.
 *
 * Поэтому имя не одно, а список: оба префикса × оба cookiePrefix (наш из
 * lib/auth.ts и дефолтный better-auth). Порядок — от самого вероятного.
 */
export const SESSION_COOKIE_NAMES = [
  "__Secure-replyra.session_token",
  "replyra.session_token",
  "__Secure-better-auth.session_token",
  "better-auth.session_token",
] as const

/**
 * Первая найденная кука сессии. `get` — это `cookies().get` из next/headers
 * или `req.cookies.get` из middleware: у обоих одна форма ответа.
 */
export function findSessionCookie<T extends { name: string; value: string }>(
  get: (name: string) => T | undefined,
): T | undefined {
  for (const name of SESSION_COOKIE_NAMES) {
    const found = get(name)
    if (found?.value) return found
  }
  return undefined
}
