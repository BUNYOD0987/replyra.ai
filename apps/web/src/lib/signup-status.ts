/** Адрес на API, который говорит, открыта ли регистрация (modules/auth/plugin.ts). */
export const SIGNUP_STATUS_PATH = "/auth/signup-status"

/**
 * Ответ API → открыта ли регистрация.
 *
 * Закрытой считаем, только если API прямо ответил `open: false`. Сбой, старый
 * API без этого адреса или непонятный ответ — форма остаётся: так сайт работал
 * до флага, а регистрацию всё равно решает сам API — закрытая откажет с
 * понятной ошибкой и ссылкой в Telegram. Ложное «закрыто» хуже: оно спрятало
 * бы форму, которая работает.
 */
export function isSignupOpen(body: unknown): boolean {
  return (body as { open?: unknown } | null)?.open !== false
}
