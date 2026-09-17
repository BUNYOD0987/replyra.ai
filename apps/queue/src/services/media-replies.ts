/**
 * Тексты вокруг голосовых и фото в Telegram — без сети и базы, чтобы их можно
 * было проверять отдельно от скачивания и модели.
 */
import { type ModelMessage, detectReplyLanguage } from "@replyra/ai"
import type { Lang } from "./greeting"

/** Почему вложение не превратилось в текст. `unsupported` — то, что бот не читает (файл, видео в Telegram). */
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
export function mediaTranscript(
  kind: "voice" | "photo" | "video",
  text: string,
  caption?: string,
): string {
  const cap = caption?.trim()
  const body = `${MEDIA_ICON[kind]} ${text}`
  return cap ? `${body}\n${cap}` : body
}

const MEDIA_ICON = { voice: "🎤", photo: "📷", video: "🎬" } as const

/**
 * Метки вложений Instagram, которые не расшифровываются моделью: стикер,
 * упоминание в истории, пересланный пост или рилс, ответ на историю. Так они
 * выглядят в переписке, и по ним модель понимает, что прислал человек, — см.
 * MEDIA_REPLY_RULE.
 */
export const IG_MARK = {
  sticker: "[sticker]",
  storyMention: "[story mention]",
  post: "🔗 [post]",
  reel: "🔗 [reel]",
  storyReply: "↩️ [story reply]",
} as const

/**
 * Правило для модели, когда текущее сообщение — вложение. Чек перевода на фото
 * — не подтверждение оплаты: бот не видит банковскую выписку, а «оплата
 * получена» от бота — обещание, за которое отвечает владелец.
 */
export const MEDIA_REPLY_RULE = [
  "Messages starting with 🎤 are transcripts of the customer's voice messages; answer them like typed text.",
  "Messages starting with 📷 describe a photo the customer sent, 🎬 — a video.",
  "If the photo or video is a payment receipt or transfer screenshot, never confirm the payment yourself — say that a manager will check it.",
  `${IG_MARK.sticker} or a lone emoji means the customer sent a sticker or reaction without words: reply with one short natural sentence that fits the conversation (thank them, greet them or ask how you can help) and never mention stickers.`,
  `${IG_MARK.post} and ${IG_MARK.reel} are a post or reel the customer shared, followed by its caption: work out from the caption which product or offer they mean; if it is unclear, ask what exactly interests them.`,
  `${IG_MARK.storyMention} means the customer mentioned the business in their story: thank them warmly in one sentence.`,
  `${IG_MARK.storyReply} is the customer's reply to the business's story.`,
].join(" ")

/**
 * Язык клиента по его прошлым сообщениям — для ответа на вложение без слов
 * (стикер, ❤️, пересланный рилс). Метки и описания пропускаем: «[sticker]»
 * латиницей детектор считает английским, а описание фото и подпись рилса —
 * не слова клиента. Расшифровка голосового и ответ на историю — его слова.
 */
export function lastCustomerLanguage(history: ModelMessage[]): Lang | null {
  for (const m of [...history].reverse()) {
    if (m.role !== "user" || typeof m.content !== "string") continue
    let words = m.content
    if (words.startsWith(IG_MARK.storyReply)) words = words.slice(IG_MARK.storyReply.length)
    else if (words.startsWith("🎤")) words = words.slice("🎤".length)
    else if (/^(\[|🔗|📷|🎬)/u.test(words)) continue
    const lang = detectReplyLanguage(words)
    if (lang) return lang
  }
  return null
}
