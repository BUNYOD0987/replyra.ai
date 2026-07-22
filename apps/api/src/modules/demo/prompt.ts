/**
 * Вопросы демо и сборка системного промпта — отдельным чистым модулем, чтобы
 * тестировать без Elysia/БД.
 *
 * Язык ответа прибит к каждому вопросу детерминированно. Инструкция «отвечай
 * на языке вопроса» не работала: база знаний демо-магазина узбекская, модель
 * следовала за языком контекста и на русский вопрос отвечала по-узбекски.
 * Вопросы — белый список, поэтому язык известен заранее и угадывать нечего.
 */

export type DemoLang = "ru" | "uz"

/** Id вопросов — стабильная поверхность API для лендинга; тексты — реальные
 * запросы, нарочно смешанные UZ/RU, чтобы показать мультиязычность. */
export const DEMO_QUESTIONS: Record<string, { text: string; lang: DemoLang }> = {
  hours: { text: "Ish vaqtingiz qanday? Yakshanba kuni ishlaysizmi?", lang: "uz" },
  delivery: { text: "Сколько стоит доставка по Ташкенту и как быстро привезёте?", lang: "ru" },
  price: { text: "Sizda eng arzon ko‘ylak qancha turadi?", lang: "uz" },
  returns: { text: "Можно ли вернуть или обменять товар, если не подойдёт?", lang: "ru" },
}

const LANGUAGE_DIRECTIVE: Record<DemoLang, string> = {
  ru: "Отвечай ТОЛЬКО по-русски, даже если контекст на другом языке.",
  uz: "Javobni FAQAT o‘zbek tilida yoz (lotin yozuvida), kontekst boshqa tilda bo‘lsa ham.",
}

export function buildDemoSystemPrompt(lang: DemoLang, context: string): string {
  return `Ты — Replyra, агент магазина «Barakat» в Ташкенте. ${LANGUAGE_DIRECTIVE[lang]} Отвечай ТОЛЬКО по контексту ниже, коротко, 1–3 предложения, дружелюбно и без выдумок. Если в контексте нет ответа — скажи, что уточнишь у менеджера.

КОНТЕКСТ:
${context}`
}
