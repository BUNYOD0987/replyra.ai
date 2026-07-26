import { describe, expect, test } from "bun:test"
import { createLoginThrottle } from "../src/lib/login-throttle"

/**
 * Перебор пароля запирается ПО АККАУНТУ.
 *
 * Лимит better-auth считает по IP, а IP берётся из заголовка, который при
 * прямом обращении к боевому хосту клиент ставит сам: меняя его на каждом
 * запросе, пароль конкретного владельца перебирался без ограничений. Корзина,
 * привязанная к адресу из тела запроса, не зависит от заголовков вообще.
 */
describe("createLoginThrottle", () => {
  const opts = { maxAttempts: 3, windowMs: 60_000, lockMs: 60_000 }

  test("запирает после исчерпания попыток", () => {
    const t = createLoginThrottle(opts)
    expect(t.retryAfter("a@b.uz")).toBe(0)
    t.fail("a@b.uz")
    t.fail("a@b.uz")
    expect(t.retryAfter("a@b.uz")).toBe(0)
    t.fail("a@b.uz")
    expect(t.retryAfter("a@b.uz")).toBeGreaterThan(0)
  })

  test("чужой аккаунт не страдает", () => {
    // Иначе перебор одного адреса выкидывал бы из системы всех остальных.
    const t = createLoginThrottle(opts)
    for (let i = 0; i < 5; i++) t.fail("жертва@b.uz")
    expect(t.retryAfter("жертва@b.uz")).toBeGreaterThan(0)
    expect(t.retryAfter("сосед@b.uz")).toBe(0)
  })

  test("регистр и пробелы не создают вторую корзину", () => {
    // Иначе лимит обходится одной заглавной буквой в адресе.
    const t = createLoginThrottle(opts)
    t.fail("  Vladelec@Shop.UZ ")
    t.fail("vladelec@shop.uz")
    t.fail("VLADELEC@SHOP.UZ")
    expect(t.retryAfter("vladelec@shop.uz")).toBeGreaterThan(0)
  })

  test("успешный вход снимает счётчик", () => {
    // Владелец, вспомнивший пароль с третьей попытки, не должен ждать.
    const t = createLoginThrottle(opts)
    t.fail("x@b.uz")
    t.fail("x@b.uz")
    t.succeed("x@b.uz")
    t.fail("x@b.uz")
    t.fail("x@b.uz")
    expect(t.retryAfter("x@b.uz")).toBe(0)
  })

  test("старые попытки выпадают из окна", () => {
    const t = createLoginThrottle(opts)
    const t0 = 1_000_000
    t.fail("y@b.uz", t0)
    t.fail("y@b.uz", t0 + 1000)
    // Третья — уже за окном: первые две не должны считаться.
    t.fail("y@b.uz", t0 + 120_000)
    expect(t.retryAfter("y@b.uz", t0 + 120_000)).toBe(0)
  })

  test("запирание истекает само", () => {
    const t = createLoginThrottle(opts)
    const t0 = 2_000_000
    for (let i = 0; i < 3; i++) t.fail("z@b.uz", t0)
    expect(t.retryAfter("z@b.uz", t0)).toBeGreaterThan(0)
    expect(t.retryAfter("z@b.uz", t0 + 61_000)).toBe(0)
  })
})
