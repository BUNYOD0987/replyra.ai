import { expect, test } from "bun:test"
import { CONTACT_BUTTON, contactCard, contactThanks } from "../src/services/lead-contact"
import { replyKeyboard } from "../src/workers/telegram-outbound.worker"

test("карточка владельцу: имя, @username, телефон и ссылка в диалог", () => {
  const card = contactCard({
    phone: "+998901234567",
    contactName: "Азиз",
    username: "aziz",
    own: true,
    link: "https://replyra.flexart.app/ru/app/conversations/c1",
  })
  expect(card).toContain("🔥 Заявка")
  expect(card).toContain("Азиз · @aziz")
  expect(card).toContain("📱 +998901234567")
  expect(card).not.toContain("чужой")
  expect(card).toContain("Открыть диалог: https://")
})

test("пересланная визитка помечена, пустой @ не печатается", () => {
  const card = contactCard({ phone: "+998900000000", own: false })
  expect(card).toContain("переслали чужой контакт")
  expect(card).not.toContain("@")
})

test("спасибо и кнопка есть на всех трёх языках", () => {
  for (const lang of ["ru", "uz", "en"] as const) {
    expect(contactThanks(lang).length).toBeGreaterThan(10)
    expect(CONTACT_BUTTON[lang]).toStartWith("📱")
  }
})

test("клавиатура: кнопка запроса номера, снятие, и ничего в бизнес-чате", () => {
  expect(replyKeyboard({ contactButton: "📱 x" })).toEqual({
    keyboard: [[{ text: "📱 x", request_contact: true }]],
    resize_keyboard: true,
    is_persistent: true,
  })
  expect(replyKeyboard({ removeKeyboard: true })).toEqual({ remove_keyboard: true })
  expect(replyKeyboard({ contactButton: "📱 x", businessConnectionId: "b" })).toBeUndefined()
  expect(replyKeyboard({})).toBeUndefined()
})
