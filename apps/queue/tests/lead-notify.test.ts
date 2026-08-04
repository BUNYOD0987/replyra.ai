import { describe, expect, test } from "bun:test"
import { leadCard, shouldNotifyOwner } from "../src/services/lead-notify"

/**
 * Уведомление владельцу в Telegram о новом человеке.
 *
 * Ради этого функция и заводилась: раньше владелец узнавал о лиде, только если
 * сам заходил в кабинет. Бот отвечает мгновенно и круглосуточно — а человек,
 * который спросил про Enterprise в три ночи, оставался незамеченным до утра.
 */

describe("кого уведомляем", () => {
  const base = { notifyChatId: "111", incomingChatId: "222", alreadyNotified: false }

  test("новый человек — уведомляем", () => {
    expect(shouldNotifyOwner(base)).toBe(true)
  })

  test("повторное сообщение того же человека — молчим", () => {
    // Иначе каждое сообщение в диалоге било бы владельцу в личку.
    expect(shouldNotifyOwner({ ...base, alreadyNotified: true })).toBe(false)
  })

  test("владелец пишет боту сам — не уведомляем себя же", () => {
    // Без этого владелец, проверяющий бота, шлёт уведомление сам себе, и
    // ответ бота на уведомление порождает следующее — переписка с самим собой.
    expect(shouldNotifyOwner({ ...base, incomingChatId: "111" })).toBe(false)
  })

  test("адрес уведомлений не задан — молчим", () => {
    expect(shouldNotifyOwner({ ...base, notifyChatId: null })).toBe(false)
  })
})

describe("карточка лида", () => {
  test("имя, username и текст вопроса", () => {
    const card = leadCard({
      contactName: "Дильноза",
      username: "dilnoza_k",
      text: "Сколько стоит Pro?",
    })
    expect(card).toContain("Дильноза")
    expect(card).toContain("@dilnoza_k")
    expect(card).toContain("Сколько стоит Pro?")
  })

  test("без username — только имя, без пустого «@»", () => {
    // У части людей username не задан: показать «@» без ничего хуже, чем
    // не показать вовсе.
    const card = leadCard({ contactName: "Дильноза", username: null, text: "привет" })
    expect(card).toContain("Дильноза")
    expect(card).not.toContain("@")
  })

  test("без имени — не показываем пустоту", () => {
    const card = leadCard({ contactName: null, username: "dilnoza_k", text: "привет" })
    expect(card).toContain("@dilnoza_k")
    expect(card.toLowerCase()).not.toContain("null")
    expect(card.toLowerCase()).not.toContain("undefined")
  })

  test("длинный вопрос обрезается — уведомление не должно быть простынёй", () => {
    const card = leadCard({ contactName: "Имя", username: null, text: "а".repeat(2000) })
    expect(card.length).toBeLessThan(600)
  })

  test("совсем пустой контакт всё равно даёт осмысленную карточку", () => {
    const card = leadCard({ contactName: null, username: null, text: "привет" })
    expect(card).toContain("привет")
    expect(card.length).toBeGreaterThan(10)
  })
})
