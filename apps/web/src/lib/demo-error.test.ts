import { expect, test } from "bun:test"
import { demoErrorKey } from "./demo-error"

test("суточные лимиты демо — отдельный текст, без «через минуту»", () => {
  expect(demoErrorKey({ error: "rate_limited" })).toBe("errorLimit")
  expect(demoErrorKey({ error: "demo_busy" })).toBe("errorLimit")
})

test("временные сбои и мусор в ответе — общий текст", () => {
  expect(demoErrorKey({ error: "demo_disabled" })).toBe("error")
  expect(demoErrorKey({ error: "demo_empty" })).toBe("error")
  expect(demoErrorKey({ text: "" })).toBe("error")
  expect(demoErrorKey(null)).toBe("error")
  expect(demoErrorKey("rate_limited")).toBe("error")
})
