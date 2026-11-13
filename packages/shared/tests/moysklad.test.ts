import { describe, expect, test } from "bun:test"
import {
  MOYSKLAD_API_URL,
  type MoyskladError,
  moyskladCheckToken,
  moyskladSearchProducts,
} from "../src/moysklad"

/**
 * Клиент МойСклад: только чтение — проверка токена и поиск товара с ценой и
 * остатком. Сеть подменена: к настоящему МойСклад тесты не обращаются.
 */
type Call = { url: string; headers: Record<string, string> }

function fakeFetch(responses: Array<{ status: number; body: unknown } | Error>) {
  const calls: Call[] = []
  let i = 0
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
    })
    const next = responses[Math.min(i++, responses.length - 1)]
    if (next instanceof Error) throw next
    return new Response(JSON.stringify(next.body), {
      status: next.status,
      headers: { "content-type": "application/json" },
    })
  }) as typeof fetch
  return { fetchFn, calls }
}

const ROW = {
  name: "Кроссовки Nike Air Max",
  code: "00017",
  article: "NK-AM-42",
  stock: 5,
  reserve: 2,
  inTransit: 0,
  quantity: 3,
  // Деньги в МойСклад — в копейках.
  salePrice: 125_000_000,
  price: 70_000_000,
  uom: { name: "шт" },
}

describe("moyskladCheckToken", () => {
  test("рабочий токен: возвращает валюту аккаунта по умолчанию", async () => {
    const { fetchFn, calls } = fakeFetch([
      {
        status: 200,
        body: {
          rows: [
            { name: "доллар", isoCode: "USD", default: false },
            { name: "сум", isoCode: "UZS", default: true },
          ],
        },
      },
    ])
    expect(await moyskladCheckToken("tok-1", { fetch: fetchFn })).toEqual({ currency: "UZS" })
    expect(calls[0]?.url.startsWith(`${MOYSKLAD_API_URL}/entity/currency`)).toBe(true)
    expect(calls[0]?.headers.authorization).toBe("Bearer tok-1")
    // Без gzip МойСклад отвечает 415 — заголовок обязателен.
    expect(calls[0]?.headers["accept-encoding"]).toBe("gzip")
  })

  test("валюту не удалось понять — токен всё равно рабочий", async () => {
    const { fetchFn } = fakeFetch([{ status: 200, body: { rows: [] } }])
    expect(await moyskladCheckToken("tok-1", { fetch: fetchFn })).toEqual({ currency: null })
  })

  test("отказы различаются: токен, права, недоступность", async () => {
    const codeFor = async (r: { status: number; body: unknown } | Error) =>
      (
        (await moyskladCheckToken("t", { fetch: fakeFetch([r]).fetchFn }).catch(
          (e) => e,
        )) as MoyskladError
      ).code
    expect(await codeFor({ status: 401, body: { errors: [{ code: 1056 }] } })).toBe("invalid_key")
    expect(await codeFor({ status: 403, body: { errors: [{ code: 1016 }] } })).toBe("forbidden")
    expect(await codeFor({ status: 429, body: {} })).toBe("rate_limited")
    expect(await codeFor({ status: 503, body: {} })).toBe("unavailable")
    expect(await codeFor(new Error("ETIMEDOUT"))).toBe("unavailable")
  })

  test("токен не попадает в текст ошибки", async () => {
    const { fetchFn } = fakeFetch([
      { status: 401, body: { errors: [{ error: "token tok-secret-9 bad" }] } },
    ])
    const err = (await moyskladCheckToken("tok-secret-9", { fetch: fetchFn }).catch(
      (e) => e,
    )) as Error
    expect(err.message).not.toContain("tok-secret-9")
  })
})

describe("moyskladSearchProducts", () => {
  test("один запрос к отчёту об остатках: цена из копеек, доступный остаток", async () => {
    const { fetchFn, calls } = fakeFetch([{ status: 200, body: { rows: [ROW] } }])
    const products = await moyskladSearchProducts("tok-1", "  Nike Air  ", {
      fetch: fetchFn,
      currency: "UZS",
    })

    const url = new URL(calls[0]?.url ?? "")
    expect(url.origin + url.pathname).toBe(`${MOYSKLAD_API_URL}/report/stock/all`)
    expect(url.searchParams.get("limit")).toBe("5")
    // Товары с нулевым остатком тоже нужны: «закончился» — это ответ клиенту.
    expect(url.searchParams.get("filter")).toBe("search=Nike Air;stockMode=all;quantityMode=all")

    expect(products).toEqual([
      {
        name: "Кроссовки Nike Air Max",
        sku: "NK-AM-42",
        barcode: null,
        brand: null,
        unit: "шт",
        // Доступно = остаток минус резерв: зарезервированное клиенту не продать.
        shops: [{ shop: "", stock: 3, price: 1_250_000, promoPrice: null, currency: "UZS" }],
      },
    ])
  })

  test("нет артикула — берётся код; нет «доступно» — берётся остаток; нет цены — null", async () => {
    const { fetchFn } = fakeFetch([
      { status: 200, body: { rows: [{ name: "Шарф", code: "00042", stock: 7 }] } },
    ])
    expect(
      await moyskladSearchProducts("tok-1", "шарф", { fetch: fetchFn, currency: null }),
    ).toEqual([
      {
        name: "Шарф",
        sku: "00042",
        barcode: null,
        brand: null,
        unit: null,
        shops: [{ shop: "", stock: 7, price: null, promoPrice: null, currency: null }],
      },
    ])
  })

  test("знаки, ломающие фильтр, из запроса убираются; пустой запрос не уходит", async () => {
    const { fetchFn, calls } = fakeFetch([{ status: 200, body: { rows: [] } }])
    await moyskladSearchProducts("tok-1", "платье; stockMode=none", {
      fetch: fetchFn,
      currency: null,
    })
    expect(new URL(calls[0]?.url ?? "").searchParams.get("filter")).toBe(
      "search=платье stockMode none;stockMode=all;quantityMode=all",
    )

    const empty = fakeFetch([{ status: 200, body: { rows: [] } }])
    expect(
      await moyskladSearchProducts("tok-1", " ;= ", { fetch: empty.fetchFn, currency: null }),
    ).toEqual([])
    expect(empty.calls).toHaveLength(0)
  })

  test("ответ не той формы — отказ, а не пустой склад", async () => {
    const { fetchFn } = fakeFetch([{ status: 200, body: { nope: true } }])
    const err = (await moyskladSearchProducts("tok-1", "x1", {
      fetch: fetchFn,
      currency: null,
    }).catch((e) => e)) as MoyskladError
    expect(err.code).toBe("bad_response")
  })
})
