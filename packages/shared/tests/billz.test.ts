import { describe, expect, test } from "bun:test"
import {
  BILLZ_API_URL,
  BILLZ_PLATFORM_ID,
  BillzError,
  billzLogin,
  billzSearchProducts,
} from "../src/billz"

/**
 * Клиент BILLZ: только чтение — вход по ключу интеграции и поиск товара с
 * ценой и остатком. Сеть подменена: к настоящему BILLZ тесты не обращаются
 * (правило их же документации — боевой API только с разрешения владельца).
 */
type Call = { url: string; method: string; headers: Record<string, string>; body?: string }

function fakeFetch(responses: Array<{ status: number; body: unknown } | Error>) {
  const calls: Call[] = []
  let i = 0
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      method: init?.method ?? "GET",
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === "string" ? init.body : undefined,
    })
    const next = responses[Math.min(i++, responses.length - 1)]
    if (next instanceof Error) throw next
    return new Response(typeof next.body === "string" ? next.body : JSON.stringify(next.body), {
      status: next.status,
      headers: { "content-type": "application/json" },
    })
  }) as typeof fetch
  return { fetchFn, calls }
}

const LOGIN_OK = {
  code: 200,
  message: "ok",
  error: null,
  data: {
    access_token: "acc-1",
    refresh_token: "ref-1",
    token_type: "Bearer",
    expires_in: 1_296_000,
  },
}

const PRODUCT = {
  id: "p1",
  name: "Air Jordan 1 High",
  sku: "THY-1232",
  barcode: "978020137962",
  brand_name: "Nike",
  measurement_unit: { id: "u1", name: "Штука", short_name: "шт" },
  shop_measurement_values: [
    { shop_id: "s1", shop_name: "Nike Store", active_measurement_value: 5 },
    { shop_id: "s2", shop_name: "Склад", active_measurement_value: 0 },
  ],
  shop_prices: [
    {
      shop_id: "s1",
      shop_name: "Nike Store",
      retail_price: 1_000_000,
      retail_currency: "UZS",
      supply_price: 600_000,
      promo_price: 0,
      promos: [],
    },
    {
      shop_id: "s2",
      shop_name: "Склад",
      retail_price: 1_000_000,
      retail_currency: "UZS",
      supply_price: 600_000,
      promo_price: 850_000,
      promos: [],
    },
  ],
}

describe("billzLogin", () => {
  test("обменивает ключ на токен и считает, когда тот истечёт", async () => {
    const { fetchFn, calls } = fakeFetch([{ status: 200, body: LOGIN_OK }])
    const token = await billzLogin("secret-key", { fetch: fetchFn, now: () => 1_000_000 })

    expect(token).toEqual({ accessToken: "acc-1", expiresAt: 1_000_000 + 1_296_000 * 1000 })
    expect(calls[0]?.url).toBe(`${BILLZ_API_URL}/v1/auth/login`)
    expect(calls[0]?.method).toBe("POST")
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({ secret_token: "secret-key" })
    expect(calls[0]?.headers["platform-id"]).toBe(BILLZ_PLATFORM_ID)
  })

  test("неверный или пустой ключ — понятный отказ, а не «что-то пошло не так»", async () => {
    for (const status of [400, 401, 403]) {
      const { fetchFn } = fakeFetch([{ status, body: { code: status, message: "forbidden" } }])
      const err = await billzLogin("bad", { fetch: fetchFn }).catch((e) => e)
      expect(err).toBeInstanceOf(BillzError)
      expect((err as BillzError).code).toBe("invalid_key")
    }
  })

  test("BILLZ недоступен или ответил мусором — это не «неверный ключ»", async () => {
    const down = await billzLogin("k", {
      fetch: fakeFetch([new Error("ECONNRESET")]).fetchFn,
    }).catch((e) => e)
    expect((down as BillzError).code).toBe("unavailable")
    const five = await billzLogin("k", {
      fetch: fakeFetch([{ status: 502, body: "bad gateway" }]).fetchFn,
    }).catch((e) => e)
    expect((five as BillzError).code).toBe("unavailable")
    const junk = await billzLogin("k", {
      fetch: fakeFetch([{ status: 200, body: { data: {} } }]).fetchFn,
    }).catch((e) => e)
    expect((junk as BillzError).code).toBe("bad_response")
  })

  test("ключ не попадает в текст ошибки", async () => {
    const { fetchFn } = fakeFetch([{ status: 401, body: { message: "secret-key-123 is invalid" } }])
    const err = (await billzLogin("secret-key-123", { fetch: fetchFn }).catch(
      (e) => e,
    )) as BillzError
    expect(err.message).not.toContain("secret-key-123")
  })
})

describe("billzSearchProducts", () => {
  test("ищет по названию и собирает цену и остаток по каждому магазину", async () => {
    const { fetchFn, calls } = fakeFetch([{ status: 200, body: { count: 1, products: [PRODUCT] } }])
    const products = await billzSearchProducts("acc-1", "  Jordan  ", { fetch: fetchFn })

    const url = new URL(calls[0]?.url ?? "")
    expect(url.origin + url.pathname).toBe(`${BILLZ_API_URL}/v2/products`)
    expect(url.searchParams.get("search")).toBe("Jordan")
    expect(url.searchParams.get("limit")).toBe("5")
    // Товар, которого нет в наличии, тоже нужен: «закончился» — это ответ.
    expect(url.searchParams.get("include_empty_stocks")).toBe("true")
    expect(calls[0]?.headers.authorization).toBe("Bearer acc-1")

    expect(products).toEqual([
      {
        name: "Air Jordan 1 High",
        sku: "THY-1232",
        barcode: "978020137962",
        brand: "Nike",
        unit: "шт",
        shops: [
          { shop: "Nike Store", stock: 5, price: 1_000_000, promoPrice: null, currency: "UZS" },
          { shop: "Склад", stock: 0, price: 1_000_000, promoPrice: 850_000, currency: "UZS" },
        ],
      },
    ])
  })

  test("ничего не найдено — пустой список, а не ошибка", async () => {
    const { fetchFn } = fakeFetch([{ status: 200, body: { count: 0, products: [] } }])
    expect(await billzSearchProducts("acc-1", "нет такого", { fetch: fetchFn })).toEqual([])
  })

  test("товар без цен или остатков не роняет разбор", async () => {
    const { fetchFn } = fakeFetch([
      {
        status: 200,
        body: { count: 1, products: [{ id: "p2", name: "Шарф", shop_prices: null }] },
      },
    ])
    expect(await billzSearchProducts("acc-1", "шарф", { fetch: fetchFn })).toEqual([
      { name: "Шарф", sku: null, barcode: null, brand: null, unit: null, shops: [] },
    ])
  })

  test("длинный запрос обрезается, пустой — не уходит вовсе", async () => {
    const { fetchFn, calls } = fakeFetch([{ status: 200, body: { count: 0, products: [] } }])
    await billzSearchProducts("acc-1", "я".repeat(500), { fetch: fetchFn })
    expect(new URL(calls[0]?.url ?? "").searchParams.get("search")?.length).toBe(100)

    const empty = fakeFetch([{ status: 200, body: { count: 0, products: [] } }])
    expect(await billzSearchProducts("acc-1", "   ", { fetch: empty.fetchFn })).toEqual([])
    expect(empty.calls).toHaveLength(0)
  })

  test("отказы различаются: токен, права, частота, недоступность", async () => {
    const codeFor = async (status: number) =>
      (
        (await billzSearchProducts("acc-1", "x", {
          fetch: fakeFetch([{ status, body: { message: "nope" } }]).fetchFn,
        }).catch((e) => e)) as BillzError
      ).code
    expect(await codeFor(401)).toBe("token_expired")
    expect(await codeFor(403)).toBe("forbidden")
    expect(await codeFor(429)).toBe("rate_limited")
    expect(await codeFor(500)).toBe("unavailable")
  })
})
