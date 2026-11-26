/**
 * Какие разделы словаря уходят в браузер — отдельно для публичных страниц и
 * для кабинета.
 *
 * Раньше в каждую страницу вшивался весь словарь языка (84 КБ для русского):
 * лендинг тащил тексты консоли разработчика и интеграций, хотя его клиентским
 * компонентам нужны шесть разделов. Серверные компоненты берут переводы на
 * сервере и в браузер ничего не шлют — сюда попадают только разделы, которые
 * читают компоненты с "use client".
 *
 * Добавил useTranslations("новый") в клиентский компонент — впиши раздел
 * сюда. Забыть не даст CI: scripts/check-i18n-parity.mjs сверяет списки с
 * кодом.
 */
export const PUBLIC_CLIENT_NAMESPACES = [
  "auth",
  "common",
  "errorPage",
  "footer",
  "home",
  "meta",
] as const

export const APP_CLIENT_NAMESPACES = [
  "adminB",
  "agents",
  "analyticsB",
  "app",
  "auth",
  "billingB",
  "developersB",
  "common",
  "connect",
  "conversationsB",
  "crmB",
  "dashboard",
  "errorPage",
  "knowledge",
  "meta",
  "orders",
  "promptStudio",
  "qrPlacard",
  "settingsB",
  "sidebar",
  "studioB",
  "topbar",
  "workflowB",
] as const

export function pickMessages(
  messages: Record<string, unknown>,
  namespaces: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(namespaces.filter((n) => n in messages).map((n) => [n, messages[n]]))
}
