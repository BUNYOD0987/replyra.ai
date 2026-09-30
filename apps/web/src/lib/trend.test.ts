import { describe, expect, test } from "bun:test"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import { dayLabel } from "./trend"

const parts = ({ day, month }: { day: number; month: number }) => `${day}/${month + 1}`

describe("dayLabel", () => {
  test("календарный день из строки API — без сдвига на часовой пояс", () => {
    expect(dayLabel("2026-09-01", parts)).toBe("1/9")
    expect(dayLabel("2026-01-09", parts)).toBe("9/1")
  })

  test("Date от Eden (полночь UTC) даёт тот же календарный день", () => {
    expect(dayLabel(new Date("2026-01-09"), parts)).toBe("9/1")
    expect(dayLabel(new Date("2026-12-31T00:00:00Z"), parts)).toBe("31/12")
  })

  test("мусор не роняет график", () => {
    expect(dayLabel("не дата", parts)).toBe("не дата")
  })
})

describe("месяцы для оси графика", () => {
  // Intl в Chrome не знает узбекских месяцев («M09 1»), поэтому они в
  // сообщениях — и их должно быть ровно двенадцать в каждом языке.
  test.each([
    ["ru", ru],
    ["uz", uz],
    ["en", en],
  ])("%s: двенадцать непустых сокращений", (_, messages) => {
    const months = messages.analyticsB.monthsShort.split(",")
    expect(months.length).toBe(12)
    expect(months.every((m) => m.trim().length > 0)).toBe(true)
  })
})
