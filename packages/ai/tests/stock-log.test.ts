import { describe, expect, test } from "bun:test"
import { BillzError, type BillzProduct, MoyskladError } from "@replyra/shared"
import { makeBillzLookup, makeMoyskladLookup, summarizeLookup, withLookupLog } from "../src/stock"

/**
 * Журнал проверок склада: по нему страница «Склад» показывает, отвечает ли
 * складская система и что спрашивают клиенты.
 */
const product = (
  name: string,
  stocks: (number | null)[],
  price: number | null = 100,
): BillzProduct => ({
  name,
  sku: null,
  barcode: null,
  brand: null,
  unit: "шт",
  shops: stocks.map((stock, i) => ({
    shop: `Магазин ${i + 1}`,
    stock,
    price,
    promoPrice: null,
    currency: "UZS",
  })),
})

describe("summarizeLookup", () => {
  test("найдено и есть в наличии: первый товар, общий остаток по магазинам, цена", () => {
    expect(
      summarizeLookup({ ok: true, products: [product("Шарф", [2, 3]), product("Шапка", [0])] }),
    ).toEqual({
      outcome: "found",
      errorCode: null,
      foundCount: 2,
      topName: "Шарф",
      topStock: 5,
      topPrice: 100,
      topCurrency: "UZS",
      availability: "in",
    })
  })

  test("акционная цена важнее обычной — её агент и называет клиенту", () => {
    const p = product("Кеды", [1])
    p.shops[0].promoPrice = 80
    expect(summarizeLookup({ ok: true, products: [p] }).topPrice).toBe(80)
  })

  test("нет в наличии — только когда остаток известен и везде ноль", () => {
    expect(summarizeLookup({ ok: true, products: [product("Шарф", [0, 0])] }).availability).toBe(
      "out",
    )
    // Первый товар кончился, но второй из найденных есть — продать есть что.
    expect(
      summarizeLookup({ ok: true, products: [product("Шарф", [0]), product("Шарф синий", [4])] })
        .availability,
    ).toBe("in")
  })

  test("остаток неизвестен — это unknown, а не «нет в наличии»", () => {
    // У базы 1С может не быть регистра остатков: товар лежит на полке, а
    // система о количестве молчит.
    const s = summarizeLookup({ ok: true, products: [product("Диван", [null], null)] })
    expect(s.availability).toBe("unknown")
    expect(s.topStock).toBeNull()
    expect(s.topPrice).toBeNull()
    expect(s.topCurrency).toBeNull()
    // Один товар с нулём и один с неизвестным остатком — тоже не «нет».
    expect(
      summarizeLookup({ ok: true, products: [product("А", [0]), product("Б", [null])] })
        .availability,
    ).toBe("unknown")
  })

  test("ничего не найдено и отказ склада", () => {
    expect(summarizeLookup({ ok: true, products: [] })).toMatchObject({
      outcome: "not_found",
      foundCount: 0,
      topName: null,
      availability: null,
    })
    expect(summarizeLookup({ ok: false, code: "rate_limited" })).toMatchObject({
      outcome: "error",
      errorCode: "rate_limited",
    })
    // Причина неизвестна — считаем «недоступен», а не пустую строку.
    expect(summarizeLookup({ ok: false }).errorCode).toBe("unavailable")
  })
})

describe("withLookupLog", () => {
  const meta = { workspaceId: "ws1", provider: "billz" as const, sandbox: false }
  const flush = () => new Promise((r) => setTimeout(r, 0))

  test("каждая проверка попадает в журнал, ответ агенту не меняется", async () => {
    const saved: unknown[] = []
    const answer = { ok: true as const, products: [product("Шарф", [3])] }
    let clock = 1000
    const lookup = withLookupLog(
      async () => {
        clock += 250
        return answer
      },
      meta,
      async (e) => {
        saved.push(e)
      },
      () => clock,
    )
    expect(await lookup("  шарф шёлковый  ")).toBe(answer)
    await flush()
    expect(saved).toEqual([
      {
        workspaceId: "ws1",
        provider: "billz",
        sandbox: false,
        query: "шарф шёлковый",
        outcome: "found",
        errorCode: null,
        foundCount: 1,
        topName: "Шарф",
        topStock: 3,
        topPrice: 100,
        topCurrency: "UZS",
        availability: "in",
        durationMs: 250,
      },
    ])
  })

  test("журнал не записался — клиент всё равно получает ответ", async () => {
    const answer = { ok: true as const, products: [] }
    const lookup = withLookupLog(
      async () => answer,
      meta,
      async () => {
        throw new Error("база недоступна")
      },
    )
    expect(await lookup("шарф")).toBe(answer)
    await flush()
  })

  test("проверка из песочницы помечается — в спрос клиентов она не идёт", async () => {
    const saved: { sandbox: boolean }[] = []
    const lookup = withLookupLog(
      async () => ({ ok: true as const, products: [] }),
      { ...meta, sandbox: true },
      async (e) => {
        saved.push(e)
      },
    )
    await lookup("шарф")
    await flush()
    expect(saved[0]?.sandbox).toBe(true)
  })
})

describe("причина отказа доходит до журнала", () => {
  test("BILLZ: лимит запросов — rate_limited, сеть — unavailable", async () => {
    const ops = {
      now: () => 0,
      login: async () => ({ accessToken: "t", expiresAt: 10 ** 12 }),
      saveToken: async () => {},
      markError: async () => {},
    }
    const conn = { secretKey: "k", accessToken: null, expiresAt: null }
    const limited = makeBillzLookup(conn, {
      ...ops,
      search: async () => {
        throw new BillzError("rate_limited")
      },
    })
    expect(await limited("шарф")).toEqual({ ok: false, code: "rate_limited" })
    const broken = makeBillzLookup(conn, {
      ...ops,
      search: async () => {
        throw new Error("socket hang up")
      },
    })
    expect(await broken("шарф")).toEqual({ ok: false, code: "unavailable" })
  })

  test("МойСклад: отозванный токен — invalid_key, и подключение помечается", async () => {
    const marked: string[] = []
    const lookup = makeMoyskladLookup({
      search: async () => {
        throw new MoyskladError("invalid_key")
      },
      markError: async (code) => {
        marked.push(code)
      },
    })
    expect(await lookup("шарф")).toEqual({ ok: false, code: "invalid_key" })
    expect(marked).toEqual(["invalid_key"])
  })
})
