/**
 * Ошибки входа и регистрации → понятная причина для человека.
 *
 * Отдельно от AuthScreen, чтобы разбор проверялся тестом: каждая ошибка здесь
 * когда-то приходила человеку не своими словами.
 */

/** Причины с собственным текстом в auth.errors.*. */
export type AuthErrorKey =
  | "invalid_credentials"
  | "email_taken"
  | "rate_limit"
  | "rate_limit_signup"
  | "network"
  | "banned"
  | "signup_closed"
  | "generic"

export type AuthError =
  /** Плашка над кнопкой. waitSeconds — только у 429: через сколько повторить. */
  | { kind: "alert"; key: AuthErrorKey; detail?: string; waitSeconds?: number }
  /** Ошибка конкретного поля — тем же текстом, что и проверка формы до отправки. */
  | { kind: "field"; field: "password"; message: "passwordLong" | "passwordNew" }

type BetterAuthError = {
  code?: string
  status?: number
  message?: string
  /** Кладёт в тело запирание по аккаунту (apps/api/src/modules/auth/plugin.ts). */
  retryAfterSeconds?: unknown
}

/**
 * Сколько ждать после 429.
 *
 * Точный срок присылает только запирание по аккаунту — retryAfterSeconds в
 * теле; первая блокировка там полминуты. Лимит better-auth по адресу и общий
 * потолок API отвечают заголовком, а его браузер с другого поддомена не видит:
 * CORS не раскрывает Retry-After. Окно у обоих — минута, поэтому без срока в
 * теле ждём минуту. Раньше текст всегда обещал «через 15 минут», и владелец,
 * ошибившийся раскладкой, ждал впустую вместо тридцати секунд.
 */
function retryAfterSeconds(err: BetterAuthError): number {
  const s = Number(err.retryAfterSeconds)
  return Number.isFinite(s) && s > 0 ? Math.ceil(s) : 60
}

export function explainAuthError(err: BetterAuthError, mode: "login" | "signup"): AuthError {
  const code = (err.code ?? "").toUpperCase()
  // Бан прилетает уже после проверки пароля (хук session.create.before на
  // API), поэтому причину видит только тот, кто ввёл верный пароль, — сам
  // владелец аккаунта.
  if (code === "USER_BANNED") return { kind: "alert", key: "banned", detail: err.message ?? "" }
  // Раньше проверки на PASSWORD ниже: код EMAIL_PASSWORD_SIGN_UP_DISABLED
  // иначе превратился бы в «неверный email или пароль».
  if (code === "EMAIL_PASSWORD_SIGN_UP_DISABLED") return { kind: "alert", key: "signup_closed" }
  // Длину пароля форма проверяет до отправки; сюда доходит, только если лимиты
  // API (minPasswordLength/maxPasswordLength) разошлись с формой. Раньше оба
  // кода попадали под «PASSWORD» ниже, и пароль длиннее 100 символов получал
  // «неверный email или пароль, проверьте раскладку».
  if (code === "PASSWORD_TOO_LONG") {
    return { kind: "field", field: "password", message: "passwordLong" }
  }
  if (code === "PASSWORD_TOO_SHORT") {
    return { kind: "field", field: "password", message: "passwordNew" }
  }
  // 429 без внятного code — ловим по статусу. «Вход в аккаунт» на регистрации
  // не к месту: у неё свой текст.
  if (err.status === 429) {
    return {
      kind: "alert",
      key: mode === "signup" ? "rate_limit_signup" : "rate_limit",
      waitSeconds: retryAfterSeconds(err),
    }
  }
  if (code.includes("ALREADY") || code.includes("EXIST"))
    return { kind: "alert", key: "email_taken" }
  if (
    code.includes("INVALID_EMAIL_OR_PASSWORD") ||
    code.includes("CREDENTIAL") ||
    code.includes("PASSWORD")
  )
    return { kind: "alert", key: "invalid_credentials" }
  return { kind: "alert", key: "generic" }
}

/** Срок словами: до минуты — секунды, дальше — минуты с округлением вверх. */
export function waitParts(seconds: number): { unit: "seconds" | "minutes"; count: number } {
  return seconds < 60
    ? { unit: "seconds", count: seconds }
    : { unit: "minutes", count: Math.ceil(seconds / 60) }
}
