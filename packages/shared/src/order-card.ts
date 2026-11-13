/**
 * Карточка нового заказа — владельцу в его Telegram.
 *
 * Отдельный модуль без node-зависимостей: карточку собирает воркер очереди
 * (заказы из мессенджеров), а при надобности соберёт и API.
 */
export type OrderCardInput = {
  items: string
  customerName: string | null
  phone: string | null
  address: string | null
  comment: string | null
  channel: string | null
}

const MAX_ITEMS = 500
const MAX_FIELD = 200

const CHANNEL_LABEL: Record<string, string> = {
  telegram: "Telegram",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  widget: "чат на сайте",
}

function clip(text: string, max: number): string {
  const flat = text.trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

/** Адрес раздела «Заказы» в кабинете. Без префикса языка: сайт выберет сам. */
export function ordersLink(webUrl: string): string | null {
  const base = webUrl.replace(/\/$/, "")
  return base ? `${base}/app/orders` : null
}

export function orderCard(order: OrderCardInput, webUrl: string): string {
  const who = [order.customerName?.trim(), order.phone?.trim()].filter(Boolean).join(" · ")
  const source = order.channel ? (CHANNEL_LABEL[order.channel] ?? order.channel) : null
  const link = ordersLink(webUrl)
  return [
    source ? `🛒 Новый заказ · ${source}` : "🛒 Новый заказ",
    who || null,
    "",
    clip(order.items, MAX_ITEMS),
    order.address?.trim() ? `Адрес: ${clip(order.address, MAX_FIELD)}` : null,
    order.comment?.trim() ? `Комментарий: ${clip(order.comment, MAX_FIELD)}` : null,
    link ? "" : null,
    link ? `Открыть: ${link}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n")
}
