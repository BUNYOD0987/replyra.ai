import { expect, test } from "bun:test"
import { clampLimit } from "../src/lib/query"

test("garbage and hostile ?limit= values never reach SQL", () => {
  // "abc" → NaN раньше уезжал в drizzle .limit(NaN) и ронял запрос 500-кой.
  expect(clampLimit("abc", 20, 100)).toBe(20)
  expect(clampLimit(undefined, 20, 100)).toBe(20)
  expect(clampLimit("", 20, 100)).toBe(20)
  // Postgres отвергает LIMIT < 0 — отрицательное зажимается в 1, не в ошибку.
  expect(clampLimit("-5", 20, 100)).toBe(1)
  expect(clampLimit("0", 20, 100)).toBe(1)
  expect(clampLimit("1e9", 20, 100)).toBe(100)
  expect(clampLimit("Infinity", 20, 100)).toBe(20)
  // Нормальные значения проходят как есть, дробные — вниз.
  expect(clampLimit("50", 20, 100)).toBe(50)
  expect(clampLimit("7.9", 20, 100)).toBe(7)
})
