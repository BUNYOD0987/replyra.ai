import { describe, expect, test } from "bun:test"
import {
  FORWARDED_CLIENT_IP_HEADER,
  FORWARD_SECRET_HEADER,
  clientIpOf,
  hasValidForwardSecret,
  withResolvedClientIp,
} from "../src/lib/client-ip"

/**
 * Адрес посетителя, заявленный сервером сайта, принимается только под общим
 * секретом. Серверные запросы Next идут к API с egress-адреса Vercel, общего
 * для многих посетителей, — без заявленного адреса все они делят одну корзину
 * лимитов. А без проверки секрета заявить адрес мог бы кто угодно и обходить
 * лимиты, меняя его на каждом запросе.
 */
const SECRET = "s".repeat(64)
const req = (h: Record<string, string>) => new Request("https://x/y", { headers: h })
const CADDY = { "x-forwarded-for": "198.51.100.4" } // что пишет Caddy: адрес собеседника

describe("clientIpOf", () => {
  test("верный секрет — берётся адрес, заявленный сервером сайта", () => {
    const r = req({
      ...CADDY,
      [FORWARD_SECRET_HEADER]: SECRET,
      [FORWARDED_CLIENT_IP_HEADER]: "203.0.113.7",
    })
    expect(clientIpOf(r, SECRET)).toBe("203.0.113.7")
  })

  test("без секрета заявка игнорируется — адрес собеседника", () => {
    const r = req({ ...CADDY, [FORWARDED_CLIENT_IP_HEADER]: "203.0.113.7" })
    expect(clientIpOf(r, SECRET)).toBe("198.51.100.4")
  })

  test("неверный секрет — игнорируется, а не отклоняет запрос", () => {
    const r = req({
      ...CADDY,
      [FORWARD_SECRET_HEADER]: "x".repeat(64),
      [FORWARDED_CLIENT_IP_HEADER]: "203.0.113.7",
    })
    expect(clientIpOf(r, SECRET)).toBe("198.51.100.4")
  })

  test("секрет не задан на API — не верим никому, даже с пустым заголовком", () => {
    const r = req({
      ...CADDY,
      [FORWARD_SECRET_HEADER]: "",
      [FORWARDED_CLIENT_IP_HEADER]: "1.1.1.1",
    })
    expect(clientIpOf(r, undefined)).toBe("198.51.100.4")
    expect(clientIpOf(r, "")).toBe("198.51.100.4")
  })

  test("под верным секретом не-IP не принимается", () => {
    const r = req({
      ...CADDY,
      [FORWARD_SECRET_HEADER]: SECRET,
      [FORWARDED_CLIENT_IP_HEADER]: "evil, 1.1.1.1",
    })
    expect(clientIpOf(r, SECRET)).toBe("198.51.100.4")
  })

  test("IPv6 от сервера сайта принимается", () => {
    const r = req({
      ...CADDY,
      [FORWARD_SECRET_HEADER]: SECRET,
      [FORWARDED_CLIENT_IP_HEADER]: "2001:db8::1",
    })
    expect(clientIpOf(r, SECRET)).toBe("2001:db8::1")
  })

  test("x-vercel-forwarded-for больше ничего не значит — его ставит кто угодно", () => {
    const r = req({ ...CADDY, "x-vercel-forwarded-for": "1.1.1.1" })
    expect(clientIpOf(r, SECRET)).toBe("198.51.100.4")
  })

  test("ПРАВЫЙ конец x-forwarded-for — левый клиент дописывает сам", () => {
    expect(clientIpOf(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }), SECRET)).toBe(
      "203.0.113.9",
    )
  })

  test("без заголовков — общее ведро, а не пропуск", () => {
    expect(clientIpOf(req({}), SECRET)).toBe("unknown")
  })
})

describe("hasValidForwardSecret", () => {
  test("секрет другой длины не роняет timingSafeEqual", () => {
    expect(hasValidForwardSecret(req({ [FORWARD_SECRET_HEADER]: "short" }), SECRET)).toBe(false)
  })
})

/**
 * better-auth читает адрес из одного заголовка и секрет проверить не умеет,
 * поэтому в него попадает только уже проверенный адрес.
 */
describe("withResolvedClientIp", () => {
  const withSecret = (h: Record<string, string>) => withResolvedClientIp(req(h), SECRET)

  test("подделанный заголовок без секрета перезаписывается адресом собеседника", () => {
    const out = withSecret({ ...CADDY, [FORWARDED_CLIENT_IP_HEADER]: "1.1.1.1" })
    expect(out.headers.get(FORWARDED_CLIENT_IP_HEADER)).toBe("198.51.100.4")
  })

  test("с секретом проходит заявленный адрес, а сам секрет дальше не идёт", () => {
    const out = withSecret({
      ...CADDY,
      [FORWARD_SECRET_HEADER]: SECRET,
      [FORWARDED_CLIENT_IP_HEADER]: "203.0.113.7",
    })
    expect(out.headers.get(FORWARDED_CLIENT_IP_HEADER)).toBe("203.0.113.7")
    expect(out.headers.get(FORWARD_SECRET_HEADER)).toBeNull()
  })

  test("адрес не определён — заголовка нет, а не мусор", () => {
    const out = withSecret({ [FORWARDED_CLIENT_IP_HEADER]: "1.1.1.1" })
    expect(out.headers.get(FORWARDED_CLIENT_IP_HEADER)).toBeNull()
  })

  test("тело доезжает до better-auth и остаётся у оригинала для счётчика неудач", async () => {
    const original = new Request("https://x/y", {
      method: "POST",
      body: '{"email":"a@b.uz"}',
      headers: CADDY,
    })
    const out = withResolvedClientIp(original, SECRET)
    expect(await out.json()).toEqual({ email: "a@b.uz" })
    expect(await original.clone().json()).toEqual({ email: "a@b.uz" })
  })
})
