import { describe, expect, test } from "bun:test"
import {
  NOTIFY_LINK_TTL_MS,
  checkNotifyStartPayload,
  makeNotifyStartPayload,
} from "@replyra/queues"
import { alertCard, cabinetLink, notifyLinkReply } from "../src/services/owner-alerts"

/**
 * Уведомления владельцу в его же боте. Раньше включить их было нечем: поле
 * notify_chat_id читалось, но нигде не заполнялось, и владелец узнавал о
 * клиентах, только заходя в кабинет.
 */

const SECRET = "test-secret"
const BOT = "bot-1"

describe("ссылка «получать уведомления»", () => {
  test("влезает в лимит Telegram на /start и проходит проверку", () => {
    const p = makeNotifyStartPayload(BOT, SECRET, 1_000_000)
    expect(p.length).toBeLessThanOrEqual(64)
    expect(p).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(checkNotifyStartPayload(p, BOT, SECRET, 1_000_000)).toBe("ok")
  })

  test("годится только для того бота, для которого выдана", () => {
    // Иначе ссылку одного бизнеса можно было бы открыть в чужом боте и
    // получать уведомления о его клиентах.
    const p = makeNotifyStartPayload(BOT, SECRET)
    expect(checkNotifyStartPayload(p, "bot-2", SECRET)).toBe("invalid")
  })

  test("через 15 минут устаревает", () => {
    const t0 = 5_000_000
    const p = makeNotifyStartPayload(BOT, SECRET, t0)
    expect(checkNotifyStartPayload(p, BOT, SECRET, t0 + NOTIFY_LINK_TTL_MS + 2000)).toBe("expired")
  })

  test("подделанная подпись или чужой секрет не проходят", () => {
    const p = makeNotifyStartPayload(BOT, SECRET)
    expect(checkNotifyStartPayload(`${p.slice(0, -2)}xx`, BOT, SECRET)).toBe("invalid")
    expect(checkNotifyStartPayload(p, BOT, "other-secret")).toBe("invalid")
    expect(checkNotifyStartPayload("notify_", BOT, SECRET)).toBe("invalid")
  })

  test("чужие /start-параметры не принимаются за нашу ссылку", () => {
    expect(checkNotifyStartPayload("staff_abc", BOT, SECRET)).toBe("not-notify")
  })
})

describe("карточки владельцу", () => {
  test("ссылка ведёт прямо в диалог, без языка — сайт выберет сам", () => {
    expect(cabinetLink("c1", "https://replyra.example/")).toBe(
      "https://replyra.example/app/conversations?open=c1",
    )
    expect(cabinetLink("c1", "")).toBeNull()
  })

  test("«ждёт ответа» — кто, что написал и куда нажать", () => {
    const card = alertCard({
      kind: "waiting",
      contactName: "Дилноза",
      username: "dilnoza_k",
      text: "Можно без чека?",
      link: "https://x/app/conversations?open=c1",
    })
    expect(card).toContain("ждёт ответа")
    expect(card).toContain("Дилноза · @dilnoza_k")
    expect(card).toContain("«Можно без чека?»")
    expect(card).toContain("Ответить: https://x/app/conversations?open=c1")
  })

  test("передача сценарием — свой заголовок; без имени и ссылки — без пустых строк", () => {
    const card = alertCard({ kind: "handoff", text: "Хочу поговорить с менеджером", link: null })
    expect(card).toContain("передал вам диалог")
    expect(card).not.toContain("null")
    expect(card).not.toContain("Ответить:")
  })

  test("ответ на привязку — на языке Telegram владельца, узбекский по умолчанию", () => {
    expect(notifyLinkReply(true, "ru")).toContain("Готово")
    expect(notifyLinkReply(true, "en-US")).toContain("Done")
    expect(notifyLinkReply(true, undefined)).toContain("Tayyor")
    expect(notifyLinkReply(false, "ru")).toContain("устарела")
  })
})
