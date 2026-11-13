import { expect, test } from "bun:test"
import { orderCard } from "../src/order-card"

/**
 * Карточка заказа владельцу в Telegram: всё, что нужно, чтобы перезвонить
 * клиенту, не открывая кабинет.
 */
test("в карточке — кто, что заказал, куда везти и где открыть", () => {
  const card = orderCard(
    {
      items: "2 платья икат, размер M",
      customerName: "Aziza",
      phone: "+998 90 123 45 67",
      address: "Чиланзар, 12",
      comment: "после 18:00",
      channel: "telegram",
    },
    "https://replyra.example/",
  )
  expect(card).toContain("Новый заказ")
  expect(card).toContain("Aziza · +998 90 123 45 67")
  expect(card).toContain("2 платья икат, размер M")
  expect(card).toContain("Адрес: Чиланзар, 12")
  expect(card).toContain("Комментарий: после 18:00")
  expect(card).toContain("Telegram")
  expect(card).toContain("https://replyra.example/app/orders")
})

test("пустые поля не оставляют в карточке пустых строк и слова «null»", () => {
  const card = orderCard(
    {
      items: "1 шарф",
      customerName: null,
      phone: null,
      address: null,
      comment: null,
      channel: null,
    },
    "",
  )
  expect(card).not.toContain("null")
  expect(card).not.toContain("Адрес")
  expect(card).not.toContain("Комментарий")
  // Без адреса сайта ссылки нет — но и обрывка «Открыть:» тоже.
  expect(card).not.toContain("Открыть")
  expect(card.split("\n").some((l) => l.trim() === "·")).toBe(false)
})

test("длинный заказ обрезается: карточка — не простыня", () => {
  const card = orderCard(
    {
      items: "я".repeat(2000),
      customerName: null,
      phone: null,
      address: null,
      comment: null,
      channel: null,
    },
    "",
  )
  expect(card.length).toBeLessThan(900)
  expect(card).toContain("…")
})
