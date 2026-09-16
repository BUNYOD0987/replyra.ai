/**
 * Ошибка → запись для журнала «Ошибки платформы» в консоли разработчика.
 *
 * Общая для API и воркера очередей: пишут в одну таблицу, и правило «что
 * сохранить» должно быть одним. Чистая функция, без базы — ради теста.
 *
 * Зачем она вообще нужна. Drizzle заворачивает любой сбой запроса в
 * DrizzleQueryError с текстом «Failed query: <sql> params: <параметры>», а
 * настоящую причину от драйвера (нарушено ограничение, не тот тип, нет
 * столбца) кладёт в `cause`. Сохраняли только `message`: в консоли было «Failed
 * query» и 500 символов параметров — при вставке фрагмента базы знаний это
 * сплошной вектор эмбеддинга из 1536 чисел, — а причины не было вовсе.
 */

/** Столько символов влезает в столбец message (обрезка при записи). */
export const ERROR_MESSAGE_LIMIT = 500
/** Стек из недр драйвера бывает в 100 КБ — таблице столько не нужно. */
export const ERROR_STACK_LIMIT = 4000
/** Причине хватает начала; остаток 500 символов — на сам запрос. */
export const ERROR_CAUSE_LIMIT = 300
/** Длиннее — это уже не значение, по которому узнают запрос, а данные. */
export const ERROR_PARAM_LIMIT = 80
/** Пакетная вставка несёт тысячи параметров; для узнавания хватит первых. */
export const ERROR_PARAMS_SHOWN = 20

export type PlatformErrorFields = { message: string; stack: string | null }

type ErrorLike = {
  message: string
  stack?: unknown
  cause?: unknown
  code?: unknown
  detail?: unknown
  query?: unknown
  params?: unknown
}

function isErrorLike(v: unknown): v is ErrorLike {
  return typeof v === "object" && v !== null && typeof (v as ErrorLike).message === "string"
}

/** Один параметр запроса — коротко: начало и сколько отрезано. */
export function shortenParam(value: unknown): string {
  let text: string
  if (value instanceof Date) text = value.toISOString()
  else if (typeof value === "string") text = value
  else if (value === undefined) text = "undefined"
  else {
    try {
      text = JSON.stringify(value) ?? String(value)
    } catch {
      text = String(value)
    }
  }
  if (text.length <= ERROR_PARAM_LIMIT) return text
  return `${text.slice(0, ERROR_PARAM_LIMIT)}… (+${text.length - ERROR_PARAM_LIMIT})`
}

/** Причина от драйвера одной строкой: «[код] текст (detail)». */
function describeCause(cause: unknown): string | null {
  if (!isErrorLike(cause)) return null
  const code = typeof cause.code === "string" && cause.code ? `[${cause.code}] ` : ""
  const detail = typeof cause.detail === "string" && cause.detail ? ` (${cause.detail})` : ""
  // Postgres бывает цитирует в тексте само значение («invalid input syntax
  // for type vector: "[0.12,…"») — потолок, чтобы и причина не стала данными.
  return `${code}${cause.message}${detail}`.slice(0, ERROR_CAUSE_LIMIT)
}

function describeParams(params: unknown[]): string {
  const shown = params.slice(0, ERROR_PARAMS_SHOWN).map(shortenParam).join(", ")
  const rest = params.length - ERROR_PARAMS_SHOWN
  return rest > 0 ? `${shown}, … (+${rest})` : shown
}

export function describePlatformError(error: unknown): PlatformErrorFields {
  if (!isErrorLike(error)) {
    return { message: String(error).slice(0, ERROR_MESSAGE_LIMIT), stack: null }
  }

  // Текст запроса оставляем — по нему узнают, какой это запрос; параметры
  // укорачиваем, иначе они вытесняют из 500 символов всё остальное.
  const summary =
    typeof error.query === "string" && Array.isArray(error.params)
      ? `Failed query: ${error.query}\nparams: ${describeParams(error.params)}`
      : error.message

  // Причина — ПЕРВОЙ строкой: при обрезке до 500 символов она обязана уцелеть,
  // и именно её консоль показывает крупно.
  const cause = describeCause(error.cause)
  const message = (cause ? `${cause}\n${summary}` : summary).slice(0, ERROR_MESSAGE_LIMIT)

  let stack = typeof error.stack === "string" ? error.stack : null
  // Первая строка стека — это тот же message целиком, с тем же вектором.
  if (stack && error.message && summary !== error.message) {
    stack = stack.split(error.message).join(summary)
  }
  if (cause && isErrorLike(error.cause)) {
    const causeStack = typeof error.cause.stack === "string" ? error.cause.stack : cause
    stack = `${stack ?? summary}\nCaused by: ${causeStack}`
  }

  return { message, stack: stack ? stack.slice(0, ERROR_STACK_LIMIT) : null }
}
