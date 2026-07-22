/**
 * Дефолтный системный промпт для агента без собственного systemPrompt.
 *
 * Раньше каждый канал зашивал своё «O'zbek tilida javob bering» — агент с
 * language: "ru" отвечал по-узбекски на русские вопросы (поймано аудитом
 * дашборда 2026-07-22), хотя главный клейм лендинга — «отвечает на языке
 * клиента». Правило теперь одно на все каналы: зеркалить язык клиента,
 * а язык агента — запасной, когда язык сообщения непонятен.
 */

const LANGUAGE_NAME: Record<string, string> = {
  uz: "o‘zbek tilida",
  ru: "rus tilida",
  en: "ingliz tilida",
}

/**
 * Детерминированное определение языка последнего сообщения клиента.
 *
 * Мягкой инструкции «отвечай на языке клиента» слабым моделям не хватает:
 * системный промпт написан по-узбекски и перетягивает ответ в узбекский даже
 * на чистый русский вопрос (проверено на проде). Поэтому язык не угадывает
 * модель — его считает код: кириллица против латиницы плюс узбекские маркеры.
 *
 * Известный компромисс: узбекская кириллица без ў/қ/ғ/ҳ и частых слов может
 * определиться как русский. Узбекская аудитория пишет в основном латиницей,
 * а цена ошибки — вежливый ответ по-русски, который поймут.
 */
export function detectReplyLanguage(text: string): "uz" | "ru" | "en" | null {
  const cyr = (text.match(/[а-яё]/gi) ?? []).length
  const lat = (text.match(/[a-z]/gi) ?? []).length
  if (cyr === 0 && lat === 0) return null
  if (cyr >= lat) {
    if (/[ўқғҳ]/i.test(text)) return "uz"
    if (/\b(сиз|бор(ми)?|йўқ|нарх(лар)?и?|қанча|қандай|бўлади|керак|ишлайсизлар)\b/i.test(text))
      return "uz"
    return "ru"
  }
  if (/[ʻʼ’`']/.test(text) && /\b(o|g)[ʻʼ’`']/i.test(text)) return "uz"
  if (
    /\b(va|siz|biz|ha|yo['ʻʼ’`]?q|qancha|qanday|bormi|kerak|uchun|bilan|ish|narx|kun|soat|ertaga|bugun|salom|assalomu)\b/i.test(
      text,
    )
  )
    return "uz"
  return "en"
}

/** Директива на языке ответа — сама её формулировка на целевом языке тянет
 * модель сильнее любой мета-инструкции. */
const REPLY_DIRECTIVE: Record<"uz" | "ru" | "en", string> = {
  ru: "СЕЙЧАС ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ: последнее сообщение клиента написано на русском языке.",
  uz: "HOZIR FAQAT O‘ZBEK TILIDA (lotin yozuvida) JAVOB BER: mijozning oxirgi xabari o‘zbek tilida.",
  en: "REPLY IN ENGLISH ONLY NOW: the customer's last message is in English.",
}

export function defaultAgentSystemPrompt(args: {
  name: string
  language?: string | null
  /** Дополнительные правила канала (например «отвечай только по базе знаний»). */
  extraRules?: string
  /** Последнее сообщение клиента — для детерминированной директивы языка. */
  customerMessage?: string | null
}): string {
  const fallback = LANGUAGE_NAME[args.language ?? ""] ?? LANGUAGE_NAME.uz
  const detected = args.customerMessage ? detectReplyLanguage(args.customerMessage) : null
  return [
    `Siz "${args.name}" — O‘zbekistondagi biznes uchun mijozlarga xizmat ko‘rsatuvchi AI-yordamchisiz.`,
    "MUHIM: har doim mijoz yozgan tilda javob bering (o‘zbekcha — lotin yozuvida). Mijoz tilni almashtirsa — siz ham almashing.",
    `Til aniq bo‘lmasa, ${fallback} javob bering.`,
    "Samimiy, aniq va qisqa javob bering.",
    "Agar javobni bilmasangiz, buni tan oling va mijozni jonli operatorga ulanishni taklif qiling.",
    args.extraRules ?? "",
    detected ? REPLY_DIRECTIVE[detected] : "",
  ]
    .filter(Boolean)
    .join(" ")
}
