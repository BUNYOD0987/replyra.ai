import { describe, expect, test } from "bun:test"
import { nextReminderSendAt as nextOf } from "../src/workers/reminder.worker"

describe("повтор напоминания", () => {
  test("daily/weekly — фиксированные сутки/неделя", () => {
    const at = new Date("2026-11-30T15:00:00Z")
    expect(nextOf(at, "daily")?.toISOString()).toBe("2026-12-01T15:00:00.000Z")
    expect(nextOf(at, "weekly")?.toISOString()).toBe("2026-12-07T15:00:00.000Z")
  })
  test("monthly — календарный месяц: 1-го остаётся 1-м, и через январь", () => {
    expect(nextOf(new Date("2026-01-31T15:00:00Z"), "monthly")?.toISOString()).toBe(
      "2026-02-28T15:00:00.000Z",
    )
    expect(nextOf(new Date("2026-12-01T15:00:00Z"), "monthly")?.toISOString()).toBe(
      "2027-01-01T15:00:00.000Z",
    )
  })
})
