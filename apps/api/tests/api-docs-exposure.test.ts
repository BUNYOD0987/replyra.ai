import { expect, test } from "bun:test"
import { shouldExposeApiDocs } from "../src/lib/api-docs"

/**
 * Схема API — это карта всех маршрутов, включая /admin/*, /billing/* и CRM.
 * В деве она нужна каждый день, в проде её незачем показывать никому.
 */

test("в проде документация закрыта", () => {
  expect(shouldExposeApiDocs("production")).toBe(false)
})

test("в деве документация открыта", () => {
  expect(shouldExposeApiDocs("development")).toBe(true)
})

test("в тестах документация открыта", () => {
  expect(shouldExposeApiDocs("test")).toBe(true)
})

test("без NODE_ENV документация открыта — это локальный запуск", () => {
  expect(shouldExposeApiDocs(undefined)).toBe(true)
})
