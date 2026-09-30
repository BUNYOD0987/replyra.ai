/**
 * История песочницы (POST /chat) — в тех же рамках, что у виджета.
 *
 * Кабинет шлёт на каждый ход всю переписку целиком: историю ведёт клиент,
 * потому что «Переспросить» срезает последний ответ у себя и отправляет
 * вопрос заново. Но тело не было ограничено ничем — ни числом сообщений, ни
 * длиной, — а квота списывает одно сообщение за запрос. Владелец даже на Free
 * мог гонять в модель контексты любого размера за счёт платформы.
 *
 * Не отказываем, а обрезаем: длинная честная сессия в песочнице не должна
 * вдруг начать падать. Модель видит последние сообщения в пределах бюджета —
 * так же, как в виджете (20 последних из базы, реплика до 2000 символов).
 */

/** Сколько последних сообщений идёт в модель. */
export const CHAT_HISTORY_MESSAGES = 20
/** Потолок одной реплики человека — как у виджета. */
export const CHAT_MESSAGE_CHARS = 2_000
/** Бюджет всей истории в символах сериализованных сообщений (~5 тыс. токенов). */
export const CHAT_HISTORY_CHARS = 20_000

type Part = { type: string; text?: unknown }
type Message = { role: string; parts: Part[] }

const sizeOf = (m: unknown) => JSON.stringify(m).length

/**
 * Первый шаг — до разбора: просто последние N элементов. Дёшево и не зависит
 * от формы сообщений, поэтому годится для ещё не проверенного тела.
 */
export function recentMessages<T>(messages: T[]): T[] {
  return messages.slice(-CHAT_HISTORY_MESSAGES)
}

/**
 * Второй шаг — после validateUIMessages: подрезать свежую реплику и уложить
 * историю в бюджет, выкидывая самые старые сообщения.
 *
 * Считаются ВСЕ части, а не только текст: инструментальные части тоже
 * присылает клиент, и подделать их так же просто. Начало истории не может
 * быть ответом агента — часть провайдеров такой диалог не принимает.
 *
 * @returns null, если даже одна свежая реплика не влезает в бюджет (не текст,
 *   а, например, вложение) — такое шлёт только самодельный клиент.
 */
export function fitHistory<T extends Message>(messages: T[]): T[] | null {
  const last = messages.at(-1)
  if (!last) return messages
  const newest = {
    ...last,
    parts: last.parts.map((p) =>
      p.type === "text" && typeof p.text === "string"
        ? { ...p, text: p.text.slice(0, CHAT_MESSAGE_CHARS) }
        : p,
    ),
  } as T
  let total = sizeOf(newest)
  if (total > CHAT_HISTORY_CHARS) return null
  const kept: T[] = [newest]
  for (let i = messages.length - 2; i >= 0; i--) {
    const size = sizeOf(messages[i])
    if (total + size > CHAT_HISTORY_CHARS) break
    kept.unshift(messages[i])
    total += size
  }
  while (kept.length > 1 && kept[0].role !== "user") kept.shift()
  return kept
}
