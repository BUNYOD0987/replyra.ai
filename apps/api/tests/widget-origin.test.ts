import { expect, test } from "bun:test"
import type { Widget } from "@replyra/db/schema"
import { originAllowed } from "../src/services/widget"

const w = (allowedOrigins: string) => ({ allowedOrigins }) as Widget

/**
 * Список разрешённых сайтов заполняет владелец руками, в свободном текстовом
 * поле. Он пишет домен так, как привык — «example.uz», «https://example.uz/»,
 * иногда с http и путём. Сравнение шло строгим равенством origin, и любая из
 * этих форм молча выключала виджет на его же сайте: сервер отвечал 403,
 * которого посетитель никогда не увидит.
 *
 * При этом послабление не должно превращаться в дыру: подстрочное сравнение
 * пропустило бы example.uz.attacker.com.
 */
test.each([
  ["example.uz", "https://example.uz", true],
  ["example.uz", "https://www.example.uz", true],
  ["www.example.uz", "https://example.uz", true],
  ["https://example.uz/", "https://example.uz", true],
  ["http://example.uz/catalog", "https://example.uz", true],
  ["example.uz, shop.uz", "https://shop.uz", true],
  ["example.uz", "https://evil.uz", false],
  ["example.uz", "https://example.uz.attacker.com", false],
  ["example.uz", "https://sub.example.uz", false],
])("allow=%p origin=%p → %p", (allow, origin, want) => {
  expect(originAllowed(w(allow as string), origin as string)).toBe(want)
})

test("пустой список означает «любой сайт» — владелец ещё вставляет сниппет", () => {
  expect(originAllowed(w(""), "https://anything.uz")).toBe(true)
})

test("без Origin запрос отклоняется, если список задан", () => {
  expect(originAllowed(w("example.uz"), null)).toBe(false)
})
