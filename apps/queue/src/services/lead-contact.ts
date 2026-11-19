import type { Lang } from "./greeting"

/**
 * Заявка с телефоном из Telegram.
 *
 * Раньше разговор в боте заканчивался ничем: человек спрашивал, бот отвечал,
 * и всё. Кнопка «оставить номер» (request_contact) превращает интерес в
 * заявку одним касанием, без ввода номера руками, а владелец сразу получает
 * карточку с телефоном — позвонить можно, пока человек ещё на связи.
 */

export const CONTACT_BUTTON: Record<Lang, string> = {
  ru: "📱 Оставить номер — перезвоним",
  uz: "📱 Raqam qoldirish — qayta qoʻngʻiroq qilamiz",
  en: "📱 Leave my number — we'll call back",
}

const THANKS: Record<Lang, string> = {
  ru: "Спасибо! Номер получили — свяжемся с вами в ближайшее время. Пока можете задавать вопросы здесь.",
  uz: "Rahmat! Raqamingizni oldik — tez orada bogʻlanamiz. Hozircha savollaringizni shu yerda berishingiz mumkin.",
  en: "Thank you! We've got your number and will contact you shortly. Meanwhile, feel free to ask questions here.",
}

export function contactThanks(lang: Lang): string {
  return THANKS[lang]
}

export function contactCard(args: {
  phone: string
  contactName?: string | null
  username?: string | null
  /** Пересланная визитка, а не свой номер — владелец должен это видеть. */
  own: boolean
  link?: string | null
}): string {
  const who = [args.contactName?.trim(), args.username ? `@${args.username}` : null]
    .filter(Boolean)
    .join(" · ")
  return [
    "🔥 Заявка: оставили номер",
    who || null,
    `📱 ${args.phone}${args.own ? "" : " (переслали чужой контакт)"}`,
    args.link ? "" : null,
    args.link ? `Открыть диалог: ${args.link}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n")
}
