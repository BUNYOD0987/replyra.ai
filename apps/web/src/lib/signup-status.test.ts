import { expect, test } from "bun:test"
import { isSignupOpen } from "./signup-status"

/**
 * По этому решению сайт прячет форму регистрации и ведёт кнопки «Начать» в
 * Telegram. QA 30.09: регистрация на проде закрыта, а сайт о флаге не знал —
 * человек заполнял форму и получал отказ только после отправки.
 */
test("API сказал «закрыто» — регистрация закрыта", () => {
  expect(isSignupOpen({ open: false })).toBe(false)
})

test("API сказал «открыто» — форма на месте", () => {
  expect(isSignupOpen({ open: true })).toBe(true)
})

test("сбой или старый API без ответа — не прячем форму: её всё равно проверит API", () => {
  expect(isSignupOpen(null)).toBe(true)
  expect(isSignupOpen(undefined)).toBe(true)
  expect(isSignupOpen({ error: "not_found" })).toBe(true)
  expect(isSignupOpen("NOT_FOUND")).toBe(true)
})
