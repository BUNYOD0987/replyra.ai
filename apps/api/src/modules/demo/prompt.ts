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

export type DemoQuestion = {
  text: string
  lang: DemoLang
  /**
   * Запрос для поиска фрагмента «откуда взят ответ» — на языке документа.
   *
   * Фрагмент ищется по совпадению корней слов (buildSnippets), а база демо
   * написана по-узбекски и по-русски: английский вопрос не совпадал с ней ни
   * одним корнем, и на /en ответ приходил без карточки источника. Поиск
   * чанков по смыслу (эмбеддинги) язык не смущает — он по-прежнему идёт по
   * `text`; подменяется только строка для подсветки фрагмента.
   */
  snippetQuery?: string
}

const DELIVERY_RU = "Сколько стоит доставка по Ташкенту и как быстро привезёте?"
const RETURNS_RU = "Можно ли вернуть или обменять товар, если не подойдёт?"

/** Id вопросов — стабильная поверхность API для лендинга; тексты — реальные
 * запросы, нарочно смешанные, чтобы показать мультиязычность. */
export const DEMO_QUESTIONS: Record<string, DemoQuestion> = {
  hours: { text: "Ish vaqtingiz qanday? Yakshanba kuni ishlaysizmi?", lang: "uz" },
  delivery: { text: DELIVERY_RU, lang: "ru" },
  price: { text: "Sizda eng arzon ko‘ylak qancha turadi?", lang: "uz" },
  returns: { text: RETURNS_RU, lang: "ru" },
  // Английская витрина была пустой обманкой: локаль /en обещает английский, а
  // все четыре вопроса приходили на узбекском и русском, и агент отвечал на
  // них же. Посетитель англоязычной страницы не видел ни одного ответа на
  // своём языке — при том что английский заявлен как один из трёх языков.
  deliveryEn: {
    text: "How much is delivery in Tashkent and how fast is it?",
    lang: "en",
    snippetQuery: DELIVERY_RU,
  },
  returnsEn: {
    text: "Can I return or exchange an item if it does not fit?",
    lang: "en",
    snippetQuery: RETURNS_RU,
  },
}

/**
 * Вопрос белого списка по id — или null.
 *
 * Только собственные ключи. DEMO_QUESTIONS — обычный объект, и прямой доступ
 * DEMO_QUESTIONS[q] находил унаследованное: на q="constructor", "toString",
 * "__proto__" возвращалась функция или Object.prototype, проверка на
 * истинность её пропускала, и запрос падал 500 внутри поиска по базе — успев
 * списать попытку из суточного бюджета демо.
 */
export function demoQuestion(id: string): DemoQuestion | null {
  return Object.hasOwn(DEMO_QUESTIONS, id) ? DEMO_QUESTIONS[id] : null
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
