import { describe, expect, test } from "bun:test"
import { SALES_TEXT, linkLang, parseSalesLink, startPayload } from "../src/services/sales-link"

/**
 * Ссылки бота-продавца приходят как «/start <payload>». Разбор обязан быть
 * строгим: неверно понятый payload либо привяжет чужой чат к уведомлениям
 * владельца, либо подтвердит клиенту заявку, которой нет.
 */

describe("startPayload", () => {
  test("достаёт параметр из /start", () => {
    expect(startPayload("/start req_abc")).toBe("req_abc")
    expect(startPayload("/start@replyra_bot staff_xyz")).toBe("staff_xyz")
  })

  test("голый /start — это не ссылка", () => {
    expect(startPayload("/start")).toBeNull()
    expect(startPayload("  /start  ")).toBeNull()
  })

  test("обычный текст и два слова после /start — не ссылка", () => {
    expect(startPayload("хочу тариф")).toBeNull()
    expect(startPayload("/start req_abc лишнее")).toBeNull()
    expect(startPayload("/startreq_abc")).toBeNull()
  })

  test("символы вне алфавита Telegram отвергаются", () => {
    expect(startPayload("/start req_<script>")).toBeNull()
  })
})

describe("parseSalesLink", () => {
  const id = "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b"

  test("заявка — только с настоящим UUID", () => {
    expect(parseSalesLink(`req_${id}`)).toEqual({ kind: "req", id })
    expect(parseSalesLink("req_123")).toBeNull()
    expect(parseSalesLink("req_")).toBeNull()
  })

  test("код привязки — не короче 16 символов", () => {
    expect(parseSalesLink("staff_AbCdEf0123456789xyz_")).toEqual({
      kind: "staff",
      code: "AbCdEf0123456789xyz_",
    })
    expect(parseSalesLink("staff_short")).toBeNull()
  })

  test("незнакомый payload — не наша ссылка", () => {
    expect(parseSalesLink("promo_2026")).toBeNull()
  })
})

describe("linkLang", () => {
  test("язык берётся из профиля Telegram", () => {
    expect(linkLang("ru")).toBe("ru")
    expect(linkLang("en-US")).toBe("en")
    expect(linkLang("uz")).toBe("uz")
  })

  test("незнакомый язык — узбекский, основная аудитория", () => {
    expect(linkLang("tr")).toBe("uz")
    expect(linkLang(null)).toBe("uz")
  })
})

test("подтверждение заявки называет тариф, период и сумму на всех трёх языках", () => {
  expect(SALES_TEXT.accepted.ru("Lite", "3 месяца", "402 300 сум")).toContain(
    "Lite, 3 месяца — 402 300 сум",
  )
  expect(SALES_TEXT.accepted.uz("Lite", "3 oy", "402 300 soʻm")).toContain("Lite tarifi, 3 oy")
  expect(SALES_TEXT.accepted.en("Lite", "3 months", "402,300 soʻm")).toContain(
    "Lite plan, 3 months",
  )
})
