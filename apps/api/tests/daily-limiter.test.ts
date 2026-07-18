import { describe, expect, test } from "bun:test"
import { createDailyLimiter } from "../src/lib/daily-limiter"

// Hermetic (no DB/API) — unlike the E2E suites in this folder, this one runs
// anywhere. Fixed timestamps: the limiter rolls on UTC day boundaries.
const DAY1 = Date.UTC(2026, 6, 18, 10, 0, 0)
const DAY1_LATER = Date.UTC(2026, 6, 18, 23, 59, 59)
const DAY2 = Date.UTC(2026, 6, 19, 0, 0, 1)

describe("createDailyLimiter", () => {
  test("per-key budget is enforced and per-day", () => {
    const l = createDailyLimiter({ perKey: 3, global: 100 })
    expect(l.allowKey("a", DAY1)).toBe(true)
    expect(l.allowKey("a", DAY1)).toBe(true)
    expect(l.allowKey("a", DAY1)).toBe(true)
    expect(l.allowKey("a", DAY1_LATER)).toBe(false)
    // другой ключ не задет
    expect(l.allowKey("b", DAY1)).toBe(true)
    // новый день — бюджет заново
    expect(l.allowKey("a", DAY2)).toBe(true)
  })

  test("global cap is independent from per-key counters", () => {
    const l = createDailyLimiter({ perKey: 100, global: 2 })
    expect(l.allowGlobal(DAY1)).toBe(true)
    expect(l.allowGlobal(DAY1)).toBe(true)
    expect(l.allowGlobal(DAY1)).toBe(false)
    expect(l.allowKey("a", DAY1)).toBe(true) // per-key жив
    expect(l.allowGlobal(DAY2)).toBe(true) // новый день
  })

  test("day roll clears both counters together", () => {
    const l = createDailyLimiter({ perKey: 1, global: 1 })
    expect(l.allowKey("a", DAY1)).toBe(true)
    expect(l.allowGlobal(DAY1)).toBe(true)
    expect(l.allowKey("a", DAY1)).toBe(false)
    expect(l.allowGlobal(DAY1)).toBe(false)
    expect(l.allowKey("a", DAY2)).toBe(true)
    expect(l.allowGlobal(DAY2)).toBe(true)
  })
})
