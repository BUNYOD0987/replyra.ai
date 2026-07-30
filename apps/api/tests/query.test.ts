import { expect, test } from "bun:test"
import { clampLimit, clampOffset } from "../src/lib/query"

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

test("?offset= допускает ноль, но не отрицательные и не бесконечные значения", () => {
  // Ноль — законная первая страница, поэтому дефолт тут именно 0, а не 1:
  // клиент выгрузки лидов считает смещение как page * 200.
  expect(clampOffset(undefined)).toBe(0)
  expect(clampOffset("")).toBe(0)
  expect(clampOffset("0")).toBe(0)
  expect(clampOffset("abc")).toBe(0)
  expect(clampOffset("Infinity")).toBe(0)
  expect(clampOffset("-10")).toBe(0)
  expect(clampOffset("200")).toBe(200)
  expect(clampOffset("7.9")).toBe(7)
  // Потолок: OFFSET 1e18 postgres примет, но сканировать до него будет вечно.
  expect(clampOffset("1e18")).toBe(100_000)
  expect(clampOffset("500", 300)).toBe(300)
})
