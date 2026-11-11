import { expect, test } from "bun:test"
import { handoffCard } from "../src/services/owner-alert"

// Карточка владельцу в Telegram: бот в чате на сайте передал диалог человеку.
test("QR guest: the card says where the person is and quotes the message", () => {
  const card = handoffCard({ text: "  Официант нагрубил  ", fromQr: true, link: "https://x/app" })
  expect(card).toContain("QR-таблички")
  expect(card).toContain("«Официант нагрубил»")
  expect(card).toContain("Открыть: https://x/app")
})

test("website chat without a link: no dangling «Открыть»", () => {
  const card = handoffCard({ text: "Позовите менеджера", fromQr: false, link: null })
  expect(card).toContain("в чате на сайте")
  expect(card).not.toContain("Открыть")
})

test("a long message is clipped — the card must stay readable", () => {
  const card = handoffCard({ text: "а".repeat(900), fromQr: false, link: null })
  expect(card).toContain("…")
  expect(card.length).toBeLessThan(420)
})
