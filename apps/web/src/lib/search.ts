/**
 * Поиск по кабинету (⌘K): то, что удобно проверять отдельно от разметки.
 */

/** С какой длины запроса спрашиваем сервер (SEARCH_MIN в API). */
export const SEARCH_MIN = 2
export const SEARCH_DEBOUNCE_MS = 200

/** Разделы кабинета: ключ подписи в словаре sidebar и адрес. */
export const SEARCH_PAGES = [
  { key: "dashboard", href: "/app/dashboard" },
  { key: "agents", href: "/app/agents" },
  { key: "conversations", href: "/app/conversations" },
  { key: "orders", href: "/app/orders" },
  { key: "warehouse", href: "/app/warehouse" },
  { key: "knowledge", href: "/app/knowledge" },
  { key: "workflow", href: "/app/workflow" },
  { key: "crm", href: "/app/crm" },
  { key: "integrations", href: "/app/integrations" },
  { key: "analytics", href: "/app/analytics" },
  { key: "billing", href: "/app/billing" },
  { key: "settings", href: "/app/settings" },
  { key: "support", href: "/app/support" },
] as const

/** Разделы, в названии которых есть набранное. Пустой запрос — все разделы. */
export function filterPages<T extends { label: string }>(pages: T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return pages
  return pages.filter((p) => p.label.toLowerCase().includes(q))
}

/**
 * Перейти по списку стрелками: с последнего пункта вниз — на первый, с первого
 * вверх — на последний. В пустом списке выбирать нечего.
 */
export function moveIndex(current: number, total: number, dir: 1 | -1): number {
  if (total <= 0) return 0
  return (current + dir + total) % total
}

/** ⌘K на Mac, Ctrl+K на остальных. Без Shift и Alt — это другие сочетания. */
export function isSearchShortcut(e: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}): boolean {
  return (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k"
}
