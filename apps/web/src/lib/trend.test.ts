import { describe, expect, test } from "bun:test"
import { dayLabel } from "./trend"

describe("dayLabel", () => {
  test("день подписан на языке интерфейса, а не «09-01»", () => {
    // «09-01» по-русски читалось как 9 января.
    expect(dayLabel("2026-09-01", "ru")).toBe("1 сент.")
    expect(dayLabel("2026-09-01", "uz")).toBe("1-sen")
    expect(dayLabel("2026-09-01", "en")).toBe("Sep 1")
  })

  test("Date от Eden (полночь UTC) даёт тот же календарный день", () => {
    expect(dayLabel(new Date("2026-01-09"), "ru")).toBe("9 янв.")
    expect(dayLabel(new Date("2026-01-09T00:00:00Z"), "en")).toBe("Jan 9")
  })

  test("мусор не роняет график", () => {
    expect(dayLabel("не дата", "ru")).toBe("не дата")
  })
})
