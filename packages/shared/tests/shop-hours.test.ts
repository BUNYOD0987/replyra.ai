import { describe, expect, test } from "bun:test"
import { isShopOpen, outOfHoursRule, parseShopHours, tashkentTime } from "@replyra/shared"

describe("parseShopHours", () => {
  test("валидный JSON → график", () => {
    expect(parseShopHours('{"open":"09:00","close":"21:00","closedDays":[0]}')).toEqual({
      open: "09:00",
      close: "21:00",
      closedDays: [0],
    })
  })
  test("битый JSON / пусто / без часов → null", () => {
    expect(parseShopHours("not json")).toBeNull()
    expect(parseShopHours(null)).toBeNull()
    expect(parseShopHours('{"open":"999","close":"21:00"}')).toBeNull()
  })
})

describe("tashkentTime", () => {
  test("UTC+5: 14:00 UTC понедельника → 19:00 по Ташкенту", () => {
    const t = tashkentTime(new Date("2026-11-30T14:00:00Z"))
    expect(t.day).toBe(1) // понедельник
    expect(t.minute).toBe(19 * 60)
  })
  test("UTC+5: 19:00 UTC → 00:00 уже вторника", () => {
    const t = tashkentTime(new Date("2026-11-30T19:00:00Z"))
    expect(t.day).toBe(2) // вторник
    expect(t.minute).toBe(0)
  })
})

describe("isShopOpen", () => {
  const h = { open: "09:00", close: "21:00", closedDays: [0] }
  test("внутри графика — открыт", () => {
    // 10:00 Ташкент = 05:00 UTC в понедельник
    expect(isShopOpen(h, new Date("2026-11-30T05:00:00Z"))).toBe(true)
  })

  test("вне графика — закрыт", () => {
    expect(isShopOpen(h, new Date("2026-11-29T20:00:00Z"))).toBe(false) // 01:00 Ташкент пн
    expect(isShopOpen(h, new Date("2026-11-30T17:00:00Z"))).toBe(false) // 22:00 Ташкент пн
  })

  test("выходной — закрыт весь день", () => {
    expect(isShopOpen(h, new Date("2026-12-06T05:00:00Z"))).toBe(false) // воскресенье
  })
  test("ночной график через полночь (22:00–06:00)", () => {
    const night = { open: "22:00", close: "06:00" }
    expect(isShopOpen(night, new Date("2026-11-30T19:00:00Z"))).toBe(true) // 00:00 вт
    expect(isShopOpen(night, new Date("2026-11-30T00:59:00Z"))).toBe(true) // 05:59 пн
    expect(isShopOpen(night, new Date("2026-11-30T01:01:00Z"))).toBe(false) // 06:01 пн
  })
})

describe("outOfHoursRule", () => {
  const h = '{"open":"09:00","close":"21:00","closedDays":[0]}'
  test("вне графика — директива с часами и просьбой отвечать", () => {
    const rule = outOfHoursRule(h, new Date("2026-11-29T20:00:00Z")) // 01:00 пн
    expect(rule).toContain("OUT-OF-HOURS")
    expect(rule).toContain("09:00–21:00")
    expect(rule).toContain("still answer")
  })

  test("внутри графика — null", () => {
    expect(outOfHoursRule(h, new Date("2026-11-30T05:00:00Z"))).toBeNull()
  })

  test("графика нет — null", () => {
    expect(outOfHoursRule(null)).toBeNull()
    expect(outOfHoursRule("broken{")).toBeNull()
  })
})
