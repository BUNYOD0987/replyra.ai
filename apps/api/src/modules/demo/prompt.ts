/**
 * Вопросы демо и сборка системного промпта — отдельным чистым модулем, чтобы
 * тестировать без Elysia/БД.
 *
 * Язык ответа прибит к каждому вопросу детерминированно. Инструкция «отвечай
 * на языке вопроса» не работала: база знаний демо-магазина узбекская, модель
 * следовала за языком контекста и на русский вопрос отвечала по-узбекски.
 * Вопросы — белый список, поэтому язык известен заранее и угадывать нечего.
 */

export type DemoLang = "ru" | "uz" | "en"

/** Id вопросов — стабильная поверхность API для лендинга; тексты — реальные
 * запросы, нарочно смешанные, чтобы показать мультиязычность. */
export const DEMO_QUESTIONS: Record<string, { text: string; lang: DemoLang }> = {
  hours: { text: "Ish vaqtingiz qanday? Yakshanba kuni ishlaysizmi?", lang: "uz" },
  delivery: { text: "Сколько стоит доставка по Ташкенту и как быстро привезёте?", lang: "ru" },
  price: { text: "Sizda eng arzon ko‘ylak qancha turadi?", lang: "uz" },
  returns: { text: "Можно ли вернуть или обменять товар, если не подойдёт?", lang: "ru" },
  // Английская витрина была пустой обманкой: локаль /en обещает английский, а
  // все четыре вопроса приходили на узбекском и русском, и агент отвечал на
  // них же. Посетитель англоязычной страницы не видел ни одного ответа на
  // своём языке — при том что английский заявлен как один из трёх языков.
  deliveryEn: { text: "How much is delivery in Tashkent and how fast is it?", lang: "en" },
  returnsEn: { text: "Can I return or exchange an item if it does not fit?", lang: "en" },
}

/**
 * Вопросы для локали страницы: сначала на её языке, следом — на остальных.
 *
 * Порядок важнее фильтрации: смесь языков — это и есть демонстрация («клиент
 * пишет на своём, агент отвечает на нём же»). Но начинать нужно с языка, на
 * котором человек читает страницу, иначе на /en он видел два узбекских и два
 * русских вопроса и уходил, решив, что английского здесь нет.
 */
export function demoQuestionsFor(locale: string): Array<{ id: string; text: string }> {
  const lang = (["uz", "ru", "en"] as const).find((l) => l === locale) ?? "uz"
  const entries = Object.entries(DEMO_QUESTIONS)
  const own = entries.filter(([, q]) => q.lang === lang)
  const rest = entries.filter(([, q]) => q.lang !== lang)
  return [...own, ...rest].map(([id, q]) => ({ id, text: q.text }))
}

const LANGUAGE_DIRECTIVE: Record<DemoLang, string> = {
  ru: "Отвечай ТОЛЬКО по-русски, даже если контекст на другом языке.",
  uz: "Javobni FAQAT o‘zbek tilida yoz (lotin yozuvida), kontekst boshqa tilda bo‘lsa ham.",
  en: "Answer ONLY in English, even though the context is in another language. Keep prices in UZS.",
}

export function buildDemoSystemPrompt(lang: DemoLang, context: string): string {
  return `Ты — Replyra, агент магазина «Barakat» в Ташкенте. ${LANGUAGE_DIRECTIVE[lang]} Отвечай ТОЛЬКО по контексту ниже, коротко, 1–3 предложения, дружелюбно и без выдумок. Если в контексте нет ответа — скажи, что уточнишь у менеджера.

КОНТЕКСТ:
${context}`
}
