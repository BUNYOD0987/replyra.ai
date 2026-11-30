/**
 * Разбор графика работы (agents.hours_json) для формы агента.
 * Дубль packages/shared/src/shop-hours.ts: клиентский бандл не должен
 * тянуть shared-баррель с node:crypto и postgres — потому парсер здесь.
 */
export type ShopHours = {
  open: string
  close: string
  closedDays?: number[]
}

export function parseShopHours(json: string | null | undefined): ShopHours | null {
  if (!json) return null
  try {
    const raw = JSON.parse(json) as Partial<ShopHours> | null
    if (!raw || typeof raw !== "object") return null
    const open = typeof raw.open === "string" && /^\d{2}:\d{2}$/.test(raw.open) ? raw.open : null
    const close =
      typeof raw.close === "string" && /^\d{2}:\d{2}$/.test(raw.close) ? raw.close : null
    if (!open || !close) return null
    const closedDays = Array.isArray(raw.closedDays)
      ? raw.closedDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : []
    return { open, close, closedDays: closedDays.length ? closedDays : undefined }
  } catch {
    return null
  }
}
