import { describe, expect, test } from "bun:test"
import { createLoginThrottle } from "../src/lib/login-throttle"

/**
 * Перебор пароля запирается ПО АККАУНТУ.
 *
 * Лимит better-auth считает по IP. До 16.09 IP брался из заголовка, который
 * при прямом обращении к боевому хосту клиент ставил сам, и пароль конкретного
 * владельца перебирался без ограничений. Теперь адрес проверенный
 * (lib/client-ip.ts), но у атакующего может быть много настоящих адресов.
 * Корзина, привязанная к адресу из тела запроса, от адресов не зависит вообще.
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

describe("нарастающая блокировка (аудит 31.07.2026)", () => {
  // Раньше блокировка была фиксированной — 15 минут с первого раза. Это
  // означало, что любой, кто знает почту владельца, десятью неверными
  // попытками выключал человека из его собственного кабинета на четверть
  // часа, и повторял это бесконечно. Проверено на живом API: после
  // блокировки правильный пароль тоже получал 429.
  const tenFails = (th: ReturnType<typeof createLoginThrottle>, at: number) => {
    for (let i = 0; i < 10; i++) th.fail("owner@shop.uz", at)
  }

  test("первая блокировка короткая, следующие длиннее", () => {
    const th = createLoginThrottle()
    let now = 1_000_000

    tenFails(th, now)
    expect(th.retryAfter("owner@shop.uz", now)).toBe(30)

    now += 31_000
    tenFails(th, now)
    expect(th.retryAfter("owner@shop.uz", now)).toBe(60)

    now += 61_000
    tenFails(th, now)
    expect(th.retryAfter("owner@shop.uz", now)).toBe(120)
  })

  test("эскалация не растёт бесконечно — упирается в потолок", () => {
    const th = createLoginThrottle()
    let now = 1_000_000
    for (let round = 0; round < 12; round++) {
      tenFails(th, now)
      now += th.retryAfter("owner@shop.uz", now) * 1000 + 1000
    }
    tenFails(th, now)
    expect(th.retryAfter("owner@shop.uz", now)).toBe(900)
  })

  test("час тишины сбрасывает уровень: снова 30 секунд, а не 15 минут", () => {
    const th = createLoginThrottle()
    let now = 1_000_000
    tenFails(th, now)
    tenFails(th, now + 31_000)
    expect(th.retryAfter("owner@shop.uz", now + 31_000)).toBe(60)

    now += 61 * 60 * 1000
    tenFails(th, now)
    expect(th.retryAfter("owner@shop.uz", now)).toBe(30)
  })

  test("пауза короче часа уровень НЕ сбрасывает — иначе блокировку обходят ожиданием", () => {
    const th = createLoginThrottle()
    let now = 1_000_000
    tenFails(th, now)
    now += 10 * 60 * 1000 // ждём 10 минут, меньше часа
    tenFails(th, now)
    expect(th.retryAfter("owner@shop.uz", now)).toBe(60)
  })

  test("удачный вход снимает и счётчик, и эскалацию", () => {
    const th = createLoginThrottle()
    const now = 1_000_000
    tenFails(th, now)
    th.succeed("owner@shop.uz")
    expect(th.retryAfter("owner@shop.uz", now)).toBe(0)
    tenFails(th, now)
    expect(th.retryAfter("owner@shop.uz", now)).toBe(30)
  })
})
