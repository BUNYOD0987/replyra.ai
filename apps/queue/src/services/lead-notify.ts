/**
 * Уведомление владельцу в Telegram о новом человеке.
 *
 * Бот отвечает мгновенно и круглосуточно, но владелец узнавал о лиде, только
 * если сам заходил в кабинет: человек, спросивший про Enterprise в три ночи,
 * оставался незамеченным до утра. Теперь карточка прилетает владельцу в личку
 * тем же ботом — отвечать можно сразу, по @username.
 */

/** Сколько текста вопроса влезает в уведомление. Дальше — уже простыня. */
const MAX_TEXT = 300

export function shouldNotifyOwner(args: {
  notifyChatId: string | null
  incomingChatId: string
  alreadyNotified: boolean
}): boolean {
  if (!args.notifyChatId) return false
  // Владелец, проверяющий бота, иначе слал бы уведомление сам себе, а ответ
  // бота на уведомление порождал бы следующее — переписка с самим собой.
  if (args.incomingChatId === args.notifyChatId) return false
  // Один раз на разговор: иначе каждое сообщение било бы владельцу в личку.
  return !args.alreadyNotified
}

export function leadCard(args: {
  contactName: string | null | undefined
  username: string | null | undefined
  text: string
  /** Ссылка в диалог в кабинете — ответить можно в один тап. */
  link?: string | null
}): string {
  // Пустого «@» быть не должно: у части людей username не задан, и показать
  // «@» без ничего хуже, чем не показать вовсе.
  const who = [args.contactName?.trim(), args.username ? `@${args.username}` : null]
    .filter(Boolean)
    .join(" · ")
  const text = args.text.length > MAX_TEXT ? `${args.text.slice(0, MAX_TEXT)}…` : args.text
  return [
    "🔔 Новый клиент в боте",
    who,
    "",
    `«${text}»`,
    args.link ? "" : null,
    args.link ? `Открыть диалог: ${args.link}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n")
}
