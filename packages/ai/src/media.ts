import { generateText } from "ai"
import { DEFAULT_MODEL } from "./models"

/**
 * Голосовое, фото или видео от покупателя → текст, с которым дальше работает обычный
 * путь канала: база знаний, язык ответа, сценарии, CRM и «Диалоги».
 *
 * Отдельным шагом, а не вложением в сам ответ агента: всё после приёма
 * сообщения опирается на его текст (поиск по базе знаний на пустом тексте
 * ничего не находит, язык ответа не определяется), а запасная модель ответа
 * gpt-4o-mini голос не принимает вовсе — «audio/ogg not supported», проверено
 * через шлюз 17.09. Поэтому запасная модель здесь своя (см. MEDIA_MODELS).
 */
const MEDIA_MODELS: Record<MediaKind, string[]> = {
  // Без запасной модели. На тишине и шуме gemini-3-flash выдумывает речь
  // («I'm not sure if I'm going to be able to make it to the meeting today»,
  // проверено 17.09) — бот ответил бы на вопрос, которого не задавали.
  // Сбой основной модели честнее: покупатель получит «напишите текстом».
  voice: [DEFAULT_MODEL],
  photo: [DEFAULT_MODEL, "google/gemini-3-flash"],
  // Видео со звуком — та же ловушка, что у голосового: без запасной модели.
  video: [DEFAULT_MODEL],
}

/** Ответ модели «речи нет» — см. инструкцию для голосового. */
export const NO_SPEECH = /^\W*no[\s_-]?speech\W*$/i

/** На одну попытку. Обычно 1,5–3 с; дольше — зависший шлюз. */
const MEDIA_TIMEOUT_MS = 40_000

/** Потолок текста: расшифровка пятиминутного голосового ~4 000 символов. */
const MAX_CHARS = { voice: 6_000, photo: 1_200, video: 1_500 } as const

export type MediaKind = "voice" | "photo" | "video"
export type MediaLang = "uz" | "ru" | "en"

const LANG_NAME: Record<MediaLang, string> = {
  uz: "Uzbek (Latin script)",
  ru: "Russian",
  en: "English",
}

function instruction(kind: MediaKind, lang: MediaLang): string {
  if (kind === "voice") {
    // Вопрос «говорит ли кто-то» — первым. Просьба «расшифруй дословно, а если
    // речи нет — ничего не пиши» не работала: на 3 с тишины, розовом шуме и
    // чистом тоне модель уверенно выдавала «Assalomu alaykum, mening
    // hisobimda muammo bor…» во всех прогонах. С этой формулировкой — NO_SPEECH
    // в 3 из 3 на каждом, а русская, узбекская и зашумлённая речь не пострадали.
    return [
      "Is a person actually speaking in this audio recording?",
      "If there are no spoken words (only silence, noise, music or tones), output exactly NO_SPEECH and nothing else.",
      "Otherwise output the spoken words verbatim in the original language, without translation or comments.",
      "Write Uzbek words in Latin script.",
    ].join(" ")
  }
  if (kind === "video") {
    // Речь в видео — только дословно и только если она есть: на немом ролике
    // модель иначе «слышит» вопрос, которого никто не задавал (как с голосовым).
    return [
      `A customer sent this short video to a business's support chat. Describe it in ${LANG_NAME[lang]}, in 1–3 short sentences, for the assistant who will reply.`,
      "Say what is shown (product, colour, model, condition) and copy every visible text, price, amount and date exactly.",
      "If a person is actually speaking, add their words verbatim in the original language; if nobody speaks, do not invent speech.",
      "Only describe: do not guess what the customer wants and never state that a payment is confirmed.",
    ].join(" ")
  }
  // Язык описания задаём явно: без этого Gemini описал русский чек
  // по-английски, и бот ответил бы узбекскому покупателю на английском —
  // язык ответа определяется по тексту сообщения.
  return [
    `A customer sent this photo to a business's support chat. Describe it in ${LANG_NAME[lang]}, in 1–3 short sentences, for the assistant who will reply.`,
    "Say what is shown (product, colour, model, condition) and copy every visible text, price, amount and date exactly.",
    "Only describe: do not guess what the customer wants and never state that a payment is confirmed.",
  ].join(" ")
}

export async function understandMedia(args: {
  kind: MediaKind
  data: Uint8Array
  mediaType: string
  /** Язык описания фото и видео. Для голосового не нужен: расшифровка — на языке речи. */
  lang: MediaLang
}): Promise<{ text: string; usage: { inputTokens: number; outputTokens: number } }> {
  let lastError: unknown
  for (const model of MEDIA_MODELS[args.kind]) {
    try {
      const result = await generateText({
        model,
        temperature: 0,
        // С запасом: у gemini-3-flash в этот потолок входят и токены
        // рассуждения — на 200 он обрывал ответ на «Ass».
        maxOutputTokens: args.kind === "voice" ? 2_000 : 1_000,
        abortSignal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: instruction(args.kind, args.lang) },
              { type: "file", data: args.data, mediaType: args.mediaType },
            ],
          },
        ],
      })
      const text = result.text.trim()
      return {
        // Пустой текст вызывающий понимает как «речи нет».
        text: NO_SPEECH.test(text) ? "" : text.slice(0, MAX_CHARS[args.kind]),
        usage: {
          inputTokens: result.usage?.inputTokens ?? 0,
          outputTokens: result.usage?.outputTokens ?? 0,
        },
      }
    } catch (e) {
      lastError = e
      console.warn(
        `[ai] media ${args.kind} failed on ${model}:`,
        e instanceof Error ? e.name : "unknown",
      )
    }
  }
  throw lastError
}
