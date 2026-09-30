/**
 * Приветствие виджета на сайте, когда владелец не задал своё. Язык — запасной
 * язык агента (agents.language), а не язык кабинета: виджет говорит с
 * посетителем сайта. Один источник для API (GET /widget/:key/config) и для
 * превью в кабинете — раньше превью показывало «Здравствуйте! Чем помочь?»,
 * а посетитель узбекского агента видел «Assalomu alaykum!…».
 *
 * Отдельный модуль, а не корень пакета: кабинет импортирует его в браузер, а
 * в корне лежит node:dns.
 */
export const WIDGET_GREETING_FALLBACK = {
  ru: "Здравствуйте! Чем могу помочь?",
  uz: "Assalomu alaykum! Qanday yordam bera olaman?",
  en: "Hello! How can I help?",
} as const

/** Что увидит посетитель первым сообщением виджета. */
export function widgetGreeting(custom: string | null | undefined, agentLanguage: string): string {
  return (
    custom ||
    WIDGET_GREETING_FALLBACK[agentLanguage as keyof typeof WIDGET_GREETING_FALLBACK] ||
    WIDGET_GREETING_FALLBACK.en
  )
}
