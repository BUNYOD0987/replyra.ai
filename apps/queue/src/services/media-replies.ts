/**
 * Тексты вокруг голосовых и фото в Telegram — без сети и базы, чтобы их можно
 * было проверять отдельно от скачивания и модели.
 */
import type { Lang } from "./greeting"

/** Почему вложение не превратилось в текст. `unsupported` — видео, стикер и т.п. */
export type MediaFailure = "unsupported" | "too_long" | "too_large" | "no_speech" | "failed"

/** Голосовые дольше не разбираем: дорого и почти всегда это не вопрос. */
export const MAX_VOICE_SEC = 300

const REPLIES: Record<MediaFailure, Record<Lang, string>> = {
  unsupported: {
    uz:
      "Kechirasiz, men hozircha matnli xabarlar, ovozli xabarlar va rasmlarni tushunaman. " +
      "Iltimos, savolingizni matn koʻrinishida yozing.",
    ru: "Извините, я понимаю текст, голосовые сообщения и фото. Напишите, пожалуйста, вопрос текстом.",
    en: "Sorry, I understand text, voice messages and photos. Please type your question.",
  },
  too_long: {
    uz: "Ovozli xabar juda uzun — men 5 daqiqagacha tinglayman. Qisqaroq yozib yuboring yoki matn bilan yozing.",
    ru: "Голосовое слишком длинное — я слушаю до 5 минут. Запишите покороче или напишите текстом.",
    en: "That voice message is too long — I can listen to up to 5 minutes. Please send a shorter one or type your question.",
  },
  too_large: {
    uz: "Fayl juda katta, uni ocha olmadim. Iltimos, savolingizni matn koʻrinishida yozing.",
    ru: "Файл слишком большой, не получилось его открыть. Напишите, пожалуйста, вопрос текстом.",
    en: "The file is too large for me to open. Please type your question.",
  },
  no_speech: {
    uz: "Ovozli xabarda gapni eshitmadim. Qaytadan yozib yuboring yoki matn bilan yozing.",
    ru: "Не расслышал голосовое. Запишите ещё раз или напишите текстом.",
    en: "I couldn't hear any speech in that voice message. Please record it again or type your question.",
  },
  failed: {
    uz: "Kechirasiz, xabarni ocha olmadim. Iltimos, savolingizni matn koʻrinishida yozing.",
    ru: "Извините, не получилось открыть сообщение. Напишите, пожалуйста, вопрос текстом.",
    en: "Sorry, I couldn't open that message. Please type your question.",
  },
}

export function mediaFailureReply(reason: MediaFailure, lang: Lang): string {
  return REPLIES[reason][lang]
}

/**
 * Как голосовое или фото выглядит в переписке: в «Диалогах», в истории для
 * модели, в карточке лида и CRM. Значок отличает расшифровку и описание от
 * слов самого человека — и владельцу, и модели.
 */
export function mediaTranscript(kind: "voice" | "photo", text: string, caption?: string): string {
  const cap = caption?.trim()
  const body = kind === "voice" ? `🎤 ${text}` : `📷 ${text}`
  return cap ? `${body}\n${cap}` : body
}

/**
 * Правило для модели, когда текущее сообщение — голосовое или фото. Чек
 * перевода на фото — не подтверждение оплаты: бот не видит банковскую выписку,
 * а «оплата получена» от бота — обещание, за которое отвечает владелец.
 */
export const MEDIA_REPLY_RULE =
  "Messages starting with 🎤 are transcripts of the customer's voice messages; answer them like typed text. " +
  "Messages starting with 📷 describe a photo the customer sent. " +
  "If the photo is a payment receipt or transfer screenshot, never confirm the payment yourself — say that a manager will check it."
