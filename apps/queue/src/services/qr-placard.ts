import type { Lang } from "./greeting"

/**
 * QR-табличка в заведении: гость сканирует код на стойке и попадает в бота по
 * deep-link `t.me/<бот>?start=qr`. Telegram присылает это как «/start qr».
 *
 * Отличие от обычного /start — в контексте: человек стоит в зале и пишет про
 * то, что видит прямо сейчас. Вопрос (цена, часы, доставка) агент закрывает
 * сам, а жалобу нельзя обсуждать вместо владельца: любое «вернём деньги»
 * от имени заведения — обещание, которого владелец не давал.
 */

/** Параметр deep-link таблички. Ссылку собирает кабинет (QrPlacard). */
export const QR_START_PAYLOAD = "qr"

export function isQrStart(payload: string | null): boolean {
  return payload === QR_START_PAYLOAD
}

const GREETING: Record<Lang, string> = {
  ru: "Здравствуйте! Спасибо, что отсканировали код.\n\nНапишите вопрос, отзыв или жалобу — на вопрос отвечу сразу, а отзыв и жалобу передам владельцу лично.",
  uz: "Assalomu alaykum! Kodni skanerlaganingiz uchun rahmat.\n\nSavol, taklif yoki shikoyatingizni yozing — savolga darhol javob beraman, taklif va shikoyatni esa egasiga shaxsan yetkazaman.",
  en: "Hello! Thanks for scanning the code.\n\nSend a question, feedback or a complaint — I answer questions right away and pass feedback and complaints to the owner personally.",
}

export function qrGreeting(lang: Lang): string {
  return GREETING[lang]
}
