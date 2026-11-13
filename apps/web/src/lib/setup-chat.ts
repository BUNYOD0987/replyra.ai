/**
 * «Настроить в чате с ИИ» — то, что кабинету нужно знать об интервью без
 * импорта @replyra/ai в браузер (тот тянет за собой базу данных).
 * Числа обязаны совпадать с серверными — тест сверяет.
 */

/** Сколько ответов владельца длится интервью (SETUP_MAX_ANSWERS на сервере). */
export const SETUP_MAX_ANSWERS = 6
/** Потолок одного ответа (SETUP_MAX_ANSWER_CHARS на сервере). */
export const SETUP_MAX_ANSWER_CHARS = 1000

export type SetupTurn = { role: "assistant" | "user"; text: string }

/** Черновик на экране проверки: списки уже развёрнуты в текст полей. */
export type SetupReview = {
  name: string
  businessType: string
  about: string
  rules: string
}

export type SetupChatState = {
  turns: SetupTurn[]
  review: SetupReview | null
  /** Кнопки-подсказки к последнему вопросу. */
  suggestions: string[]
}

/**
 * Интервью переживает перезагрузку страницы и случайный «назад»: на телефоне
 * вкладку выгружают из памяти, стоит свернуть браузер, и пять ответов
 * пришлось бы набирать заново. sessionStorage, а не localStorage: это
 * незаконченное действие одной вкладки, а не настройка кабинета.
 */
const STORAGE_KEY = "replyra:setup-chat:v1"

function isTurn(x: unknown): x is SetupTurn {
  const turn = x as SetupTurn | null
  return (
    typeof turn === "object" &&
    turn !== null &&
    (turn.role === "assistant" || turn.role === "user") &&
    typeof turn.text === "string" &&
    turn.text.length > 0
  )
}

function isReview(x: unknown): x is SetupReview {
  const r = x as SetupReview | null
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.name === "string" &&
    typeof r.businessType === "string" &&
    typeof r.about === "string" &&
    typeof r.rules === "string"
  )
}

/** Разобрать сохранённое состояние; всё непонятное — как будто его нет. */
export function parseSetupChatState(raw: string | null): SetupChatState | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as { turns?: unknown; review?: unknown; suggestions?: unknown }
    if (!Array.isArray(data.turns) || data.turns.length < 2 || !data.turns.every(isTurn)) {
      return null
    }
    // Первой всегда идёт наша реплика; иначе это не наша переписка.
    if (data.turns[0]?.role !== "assistant") return null
    // Подсказки относятся к вопросу, на который ещё не ответили. Если последним
    // идёт ответ владельца, предлагать их уже не к чему.
    const awaiting = data.turns[data.turns.length - 1]?.role === "assistant"
    const suggestions =
      awaiting && Array.isArray(data.suggestions)
        ? data.suggestions.filter((x): x is string => typeof x === "string" && x.length > 0)
        : []
    return {
      turns: data.turns,
      review: isReview(data.review) ? data.review : null,
      suggestions: suggestions.slice(0, 3),
    }
  } catch {
    return null
  }
}

export function loadSetupChat(): SetupChatState | null {
  try {
    return parseSetupChatState(window.sessionStorage.getItem(STORAGE_KEY))
  } catch {
    // Хранилище закрыто (приватный режим, политика браузера) — просто без него.
    return null
  }
}

export function saveSetupChat(state: SetupChatState): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // см. loadSetupChat
  }
}

export function clearSetupChat(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // см. loadSetupChat
  }
}
