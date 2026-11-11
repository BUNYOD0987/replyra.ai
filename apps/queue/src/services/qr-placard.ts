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

/**
 * Правило для диалогов с таблички. Исключение из HANDOFF_RULE: там передача
 * человеку только по просьбе клиента, здесь жалоба уходит владельцу сразу —
 * гость ждёт у стойки, и спрашивать «передать ли менеджеру?» незачем.
 */
export const QR_COMPLAINT_RULE = [
  "This customer scanned the QR placard inside the business and is probably still there.",
  "If the message is a complaint or negative feedback (bad service, rude staff, wrong order, a defective product, a long wait, dirt, an overcharge), do not argue, do not explain it away and do not promise refunds, discounts, replacements or compensation — you cannot grant them.",
  "For a complaint call requestHuman right away, without asking for consent first, then apologise in one sentence and say the owner has been told and will reply in this chat.",
  "Ordinary questions (prices, opening hours, delivery, availability) and praise you answer yourself as usual.",
].join(" ")
