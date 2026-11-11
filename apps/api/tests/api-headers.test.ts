import { describe, expect, test } from "bun:test"
import { API_URL } from "./helpers"

/**
 * Что API сообщает о себе в заголовках и ответах на кривые запросы.
 *
 * CORS: куки разрешены только нашему кабинету. Раньше allow-credentials
 * стоял на каждом ответе — в паре с «*» на /health и с отражённым чужим
 * origin на /widget/*, — а expose-headers перечислял имена заголовков
 * запроса (за Caddy — via, x-forwarded-for: схема прокси наружу).
 *
 * Валидация: 422 без эха присланного тела. Дефолтный ответ Elysia клал тело
 * в found целиком — 2 МБ на входе давали 2 МБ (в dev — 4 МБ) ответа.
 */

const WEB = process.env.WEB_URL ?? "http://localhost:3000"
const EVIL = "https://evil.example"

const acac = (res: Response) => res.headers.get("access-control-allow-credentials")
const acao = (res: Response) => res.headers.get("access-control-allow-origin")

describe("CORS", () => {
  test("кабинет: origin и credentials — на обычном ответе", async () => {
    const res = await fetch(`${API_URL}/agents`, { headers: { origin: WEB } })
    expect(acao(res)).toBe(WEB)
    expect(acac(res)).toBe("true")
  })

  test("кабинет: preflight тоже с credentials — без него браузер не пошлёт куки", async () => {
    const res = await fetch(`${API_URL}/agents`, {
      method: "OPTIONS",
      headers: {
        origin: WEB,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    })
    expect(res.status).toBe(204)
    expect(acao(res)).toBe(WEB)
    expect(acac(res)).toBe("true")
  })

  test("preflight помнится долго — иначе каждое сохранение идёт двумя запросами", async () => {
    // Плагин по умолчанию ставит 5 секунд: браузер заново слал OPTIONS почти
    // перед каждым POST из кабинета — лишний круг до сервера.
    const res = await fetch(`${API_URL}/agents`, {
      method: "OPTIONS",
      headers: {
        origin: WEB,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    })
    expect(Number(res.headers.get("access-control-max-age"))).toBeGreaterThanOrEqual(600)
  })

  test("чужой сайт на приватном маршруте: ни origin, ни credentials", async () => {
    const res = await fetch(`${API_URL}/agents`, { headers: { origin: EVIL } })
    expect(acao(res)).toBeNull()
    expect(acac(res)).toBeNull()
  })

  test("/health: без credentials", async () => {
    const res = await fetch(`${API_URL}/health`)
    expect(acac(res)).toBeNull()
  })

  test("виджет на чужом сайте: origin отражается, credentials нет", async () => {
    const res = await fetch(`${API_URL}/widget/wk_nope/config`, { headers: { origin: EVIL } })
    expect(acao(res)).toBe(EVIL)
    expect(acac(res)).toBeNull()
    const pre = await fetch(`${API_URL}/widget/wk_nope/message`, {
      method: "OPTIONS",
      headers: {
        origin: EVIL,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    })
    expect(acao(pre)).toBe(EVIL)
    expect(acac(pre)).toBeNull()
  })

  test("expose-headers не пересказывает заголовки запроса", async () => {
    const res = await fetch(`${API_URL}/health`, {
      headers: { origin: WEB, via: "1.1 caddy", "x-forwarded-for": "203.0.113.9" },
    })
    const exposed = res.headers.get("access-control-expose-headers") ?? ""
    expect(exposed).not.toContain("x-forwarded-for")
    expect(exposed).not.toContain("via")
    expect(exposed).not.toContain("host")
  })
})

describe("кривые запросы", () => {
  test("422 без эха тела", async () => {
    const payload = "A".repeat(100_000)
    const res = await fetch(`${API_URL}/demo/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ q: payload }),
    })
    expect(res.status).toBe(422)
    const text = await res.text()
    expect(text.length).toBeLessThan(1024)
    expect(text).not.toContain("AAAAAAAAAA")
    expect(JSON.parse(text)).toMatchObject({ error: "validation", on: "body", property: "/q" })
  })

  test("тело больше потолка → 413 до разбора", async () => {
    const res = await fetch(`${API_URL}/demo/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ q: "A".repeat(12 * 1024 * 1024) }),
    })
    expect(res.status).toBe(413)
  })
})
