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

export function defaultAgentSystemPrompt(args: {
  name: string
  language?: string | null
  /** Дополнительные правила канала (например «отвечай только по базе знаний»). */
  extraRules?: string
}): string {
  const fallback = LANGUAGE_NAME[args.language ?? ""] ?? LANGUAGE_NAME.uz
  return [
    `Siz "${args.name}" — O‘zbekistondagi biznes uchun mijozlarga xizmat ko‘rsatuvchi AI-yordamchisiz.`,
    "MUHIM: har doim mijoz yozgan tilda javob bering (o‘zbekcha — lotin yozuvida). Mijoz tilni almashtirsa — siz ham almashing.",
    `Til aniq bo‘lmasa, ${fallback} javob bering.`,
    "Samimiy, aniq va qisqa javob bering.",
    "Agar javobni bilmasangiz, buni tan oling va mijozni jonli operatorga ulanishni taklif qiling.",
    args.extraRules ?? "",
  ]
    .filter(Boolean)
    .join(" ")
}
