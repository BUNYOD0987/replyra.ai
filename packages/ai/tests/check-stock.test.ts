import { describe, expect, test } from "bun:test"
import { BillzError, type BillzProduct, MoyskladError, OnecError } from "@replyra/shared"
import { agentInstructions } from "../src/agents"
import { makeBillzLookup, makeMoyskladLookup, makeOnecLookup } from "../src/stock"
import { buildTools } from "../src/tools"
import { STOCK_RULE, type StockAnswer, checkStock } from "../src/tools/check-stock"

/**
 * Склад в разговоре: агент спрашивает складскую систему магазина и называет
 * цену и остаток на эту минуту.
 */
const JORDAN: BillzProduct = {
  name: "Air Jordan 1 High",
  sku: "THY-1232",
  barcode: null,
  brand: "Nike",
  unit: "шт",
  shops: [
    { shop: "Nike Store", stock: 5, price: 1_000_000, promoPrice: null, currency: "UZS" },
    { shop: "Склад", stock: 0, price: 1_000_000, promoPrice: 850_000, currency: "UZS" },
  ],
}

// biome-ignore lint/suspicious/noExplicitAny: вызов execute инструмента напрямую, мимо модели
const run = (tool: any, input: Record<string, unknown>) => tool.execute(input, {} as never)

describe("checkStock", () => {
  test("инструмент есть только у воркспейса с подключённым складом", () => {
    const base = { workspaceId: "ws", ragEnabled: false, conversationId: "c1" }
    expect(Object.keys(buildTools(base))).not.toContain("checkStock")
    expect(
      Object.keys(buildTools({ ...base, stockLookup: async () => ({ ok: true, products: [] }) })),
    ).toContain("checkStock")
  })

  test("найденный товар: цена, остаток по магазинам и общий остаток", async () => {
    const queries: string[] = []
    const tool = checkStock(async (q) => {
      queries.push(q)
      return { ok: true, products: [JORDAN] }
    })
    const out = await run(tool, { query: "  jordan 1  " })

    expect(queries).toEqual(["jordan 1"])
    expect(out.found).toBe(true)
    expect(out.products).toEqual([
      {
        name: "Air Jordan 1 High",
        sku: "THY-1232",
        unit: "шт",
        totalInStock: 5,
        shops: [
          { shop: "Nike Store", inStock: 5, price: 1_000_000, promoPrice: null, currency: "UZS" },
          { shop: "Склад", inStock: 0, price: 1_000_000, promoPrice: 850_000, currency: "UZS" },
        ],
      },
    ])
  })

  test("остаток неизвестен — это не ноль: «нет в наличии» агент не скажет", async () => {
    // База 1С без регистра остатков отдаёт цену, а остаток — null. Раньше общий
    // остаток считался как 0, и агент отвечал клиенту «нет в наличии» о товаре,
    // про который склад просто ничего не сказал.
    const tool = checkStock(async () => ({
      ok: true,
      products: [
        {
          ...JORDAN,
          shops: [{ shop: "", stock: null, price: 450_000, promoPrice: null, currency: null }],
        },
      ],
    }))
    const out = await run(tool, { query: "jordan" })
    expect(out.products[0].totalInStock).toBeNull()
    expect(out.products[0].shops[0].inStock).toBeNull()
    expect(out.products[0].shops[0].price).toBe(450_000)
    // Слабая модель по одному null говорила «есть в наличии» — поэтому рядом с
    // товаром лежит прямое указание, как с инструментом «не найдено».
    expect(out.products[0].tellCustomer).toMatch(/not known/i)
  })

  test("остаток известен — лишних указаний у товара нет", async () => {
    const out = await run(
      checkStock(async () => ({ ok: true, products: [JORDAN] })),
      {
        query: "jordan",
      },
    )
    expect(out.products[0].tellCustomer).toBeUndefined()
  })

  test("остаток известен не по всем магазинам — складываются известные", async () => {
    const tool = checkStock(async () => ({
      ok: true,
      products: [
        {
          ...JORDAN,
          shops: [
            { shop: "A", stock: null, price: 1, promoPrice: null, currency: "UZS" },
            { shop: "B", stock: 3, price: 1, promoPrice: null, currency: "UZS" },
            { shop: "C", stock: 0, price: 1, promoPrice: null, currency: "UZS" },
          ],
        },
      ],
    }))
    expect((await run(tool, { query: "jordan" })).products[0].totalInStock).toBe(3)
  })

  test("правило: неизвестное (null) не выдавать ни за ноль, ни за цену", () => {
    expect(STOCK_RULE).toMatch(/null/)
    expect(STOCK_RULE).toMatch(/not known|unknown/i)
  })

  test("ничего не найдено — агенту велено так и сказать, а не выдумывать", async () => {
    const out = await run(
      checkStock(async () => ({ ok: true, products: [] })),
      { query: "нет такого" },
    )
    expect(out.found).toBe(false)
    expect(out.tellCustomer).toMatch(/not found/i)
  })

  test("склад не ответил — агент не гадает, а уточняет у человека", async () => {
    const out = await run(
      checkStock(async () => ({ ok: false })),
      { query: "jordan" },
    )
    expect(out.found).toBe(false)
    expect(out.unavailable).toBe(true)
    expect(out.tellCustomer).toMatch(/do not guess/i)
  })

  test("сбой внутри поиска не роняет ответ агента", async () => {
    const tool = checkStock(async () => {
      throw new Error("boom")
    })
    const out = await run(tool, { query: "jordan" })
    expect(out.unavailable).toBe(true)
  })
})

describe("правило проверки склада", () => {
  test("добавляется только вместе с инструментом", () => {
    const withTool = agentInstructions(
      { systemPrompt: "Ты продавец." },
      { canHandOff: false, canCheckStock: true },
    )
    const without = agentInstructions({ systemPrompt: "Ты продавец." }, { canHandOff: false })
    expect(withTool).toContain(STOCK_RULE)
    expect(without).not.toContain("checkStock")
  })
})

describe("makeBillzLookup", () => {
  const HOUR = 60 * 60 * 1000
  const NOW = 1_800_000_000_000

  function setup(
    conn: { accessToken: string | null; expiresAt: number | null },
    search: Array<BillzProduct[] | BillzError>,
  ) {
    const log = {
      logins: 0,
      searches: [] as string[],
      saved: [] as string[],
      errors: [] as string[],
    }
    let i = 0
    const lookup = makeBillzLookup(
      { secretKey: "key", ...conn },
      {
        now: () => NOW,
        login: async () => {
          log.logins++
          return { accessToken: `fresh-${log.logins}`, expiresAt: NOW + 15 * 24 * HOUR }
        },
        search: async (token) => {
          log.searches.push(token)
          const next = search[Math.min(i++, search.length - 1)]
          if (next instanceof BillzError) throw next
          return next as BillzProduct[]
        },
        saveToken: async (t) => {
          log.saved.push(t.accessToken)
        },
        markError: async (code) => {
          log.errors.push(code)
        },
      },
    )
    return { lookup, log }
  }

  test("живой токен используется без повторного входа", async () => {
    const { lookup, log } = setup({ accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR }, [
      [JORDAN],
    ])
    const res = (await lookup("jordan")) as Extract<StockAnswer, { ok: true }>
    expect(res.products).toHaveLength(1)
    expect(log.logins).toBe(0)
    expect(log.searches).toEqual(["cached"])
  })

  test("токена нет или он вот-вот истечёт — сначала вход, новый токен сохраняется", async () => {
    for (const conn of [
      { accessToken: null, expiresAt: null },
      { accessToken: "old", expiresAt: NOW + 10 * 60 * 1000 },
    ]) {
      const { lookup, log } = setup(conn, [[JORDAN]])
      await lookup("jordan")
      expect(log.logins).toBe(1)
      expect(log.searches).toEqual(["fresh-1"])
      expect(log.saved).toEqual(["fresh-1"])
    }
  })

  test("BILLZ отозвал токен раньше срока: один повторный вход и одна повторная попытка", async () => {
    const { lookup, log } = setup({ accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR }, [
      new BillzError("token_expired", 401),
      [JORDAN],
    ])
    const res = await lookup("jordan")
    expect(res.ok).toBe(true)
    expect(log.logins).toBe(1)
    expect(log.searches).toEqual(["cached", "fresh-1"])
  })

  test("токен не принимается и после входа — не зацикливаемся", async () => {
    const { lookup, log } = setup({ accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR }, [
      new BillzError("token_expired", 401),
    ])
    expect((await lookup("jordan")).ok).toBe(false)
    expect(log.logins).toBe(1)
    expect(log.searches).toHaveLength(2)
  })

  test("у ключа отобрали права — подключение помечается ошибкой, владелец увидит причину", async () => {
    const { lookup, log } = setup({ accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR }, [
      new BillzError("forbidden", 403),
    ])
    expect((await lookup("jordan")).ok).toBe(false)
    expect(log.errors).toEqual(["forbidden"])
  })

  test("BILLZ временно недоступен или частит — подключение не трогаем", async () => {
    for (const code of ["unavailable", "rate_limited"] as const) {
      const { lookup, log } = setup({ accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR }, [
        new BillzError(code),
      ])
      expect((await lookup("jordan")).ok).toBe(false)
      expect(log.errors).toEqual([])
    }
  })
  test("полный запрос ничего не дал — ищем по самому длинному слову и сверяем остальные", async () => {
    // Модель переставляет слова: клиент спросил «шарф шёлковый», в запрос ушло
    // «шёлковый шарф». Поиск BILLZ — подстрока, и такой запрос товар
    // «Шарф шёлковый» может не найти. Тогда ищем по одному слову, а остальные
    // слова проверяем сами — чтобы не подсунуть «Шарф шерстяной».
    const SILK = { ...JORDAN, name: "Шарф шёлковый", sku: "SH-010" }
    const WOOL = { ...JORDAN, name: "Шарф шерстяной", sku: "SH-011" }
    const asked: string[] = []
    const lookup = makeBillzLookup(
      { secretKey: "key", accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR },
      {
        now: () => NOW,
        login: async () => ({ accessToken: "fresh", expiresAt: NOW + 15 * 24 * HOUR }),
        search: async (_token, q) => {
          asked.push(q)
          return q === "шёлковый" ? [SILK] : q === "шарф" ? [SILK, WOOL] : []
        },
        saveToken: async () => {},
        markError: async () => {},
      },
    )
    const res = (await lookup("шёлковый шарф")) as Extract<StockAnswer, { ok: true }>
    expect(res.products.map((p) => p.name)).toEqual(["Шарф шёлковый"])
    expect(asked).toEqual(["шёлковый шарф", "шёлковый"])
  })

  test("запасной поиск не подсовывает товар, в котором нет остальных слов запроса", async () => {
    const WOOL = { ...JORDAN, name: "Шарф шерстяной", sku: "SH-011" }
    const lookup = makeBillzLookup(
      { secretKey: "key", accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR },
      {
        now: () => NOW,
        login: async () => ({ accessToken: "fresh", expiresAt: NOW + 15 * 24 * HOUR }),
        search: async (_token, q) => (q === "шарф" ? [WOOL] : []),
        saveToken: async () => {},
        markError: async () => {},
      },
    )
    const res = (await lookup("шёлковый шарф")) as Extract<StockAnswer, { ok: true }>
    expect(res.products).toEqual([])
  })

  test("если полный запрос нашёл товар, лишних обращений к BILLZ нет", async () => {
    const { lookup, log } = setup({ accessToken: "cached", expiresAt: NOW + 5 * 24 * HOUR }, [
      [JORDAN],
    ])
    await lookup("air jordan")
    expect(log.searches).toHaveLength(1)
  })
})

describe("makeMoyskladLookup", () => {
  function setup(search: Array<BillzProduct[] | MoyskladError>) {
    const log = { searches: [] as string[], errors: [] as string[] }
    let i = 0
    const lookup = makeMoyskladLookup({
      search: async (q) => {
        log.searches.push(q)
        const next = search[Math.min(i++, search.length - 1)]
        if (next instanceof MoyskladError) throw next
        return next as BillzProduct[]
      },
      markError: async (code) => {
        log.errors.push(code)
      },
    })
    return { lookup, log }
  }

  test("найденный товар возвращается как есть — одним запросом", async () => {
    const { lookup, log } = setup([[JORDAN]])
    const res = (await lookup("jordan")) as Extract<StockAnswer, { ok: true }>
    expect(res.products).toEqual([JORDAN])
    expect(log.searches).toEqual(["jordan"])
  })

  test("токен отозван или прав нет — подключение помечается ошибкой", async () => {
    for (const code of ["invalid_key", "forbidden"] as const) {
      const { lookup, log } = setup([new MoyskladError(code)])
      expect((await lookup("jordan")).ok).toBe(false)
      expect(log.errors).toEqual([code])
    }
  })

  test("МойСклад временно недоступен — подключение не трогаем", async () => {
    const { lookup, log } = setup([new MoyskladError("unavailable")])
    expect((await lookup("jordan")).ok).toBe(false)
    expect(log.errors).toEqual([])
  })

  test("слова в другом порядке — тот же запасной поиск по словам, что у BILLZ", async () => {
    const SILK = { ...JORDAN, name: "Шарф шёлковый", sku: "SH-010" }
    const asked: string[] = []
    const lookup = makeMoyskladLookup({
      search: async (q) => {
        asked.push(q)
        return q === "шёлковый" ? [SILK] : []
      },
      markError: async () => {},
    })
    const res = (await lookup("шёлковый шарф")) as Extract<StockAnswer, { ok: true }>
    expect(res.products.map((p) => p.name)).toEqual(["Шарф шёлковый"])
    expect(asked).toEqual(["шёлковый шарф", "шёлковый"])
  })
})

describe("makeOnecLookup", () => {
  test("найденный товар возвращается; пароль отклонён — подключение помечается ошибкой", async () => {
    const errors: string[] = []
    const ok = makeOnecLookup({ search: async () => [JORDAN], markError: async () => {} })
    expect(await ok("jordan")).toEqual({ ok: true, products: [JORDAN] })

    const denied = makeOnecLookup({
      search: async () => {
        throw new OnecError("invalid_key", 401)
      },
      markError: async (code) => {
        errors.push(code)
      },
    })
    expect((await denied("jordan")).ok).toBe(false)
    expect(errors).toEqual(["invalid_key"])
  })

  test("не найдено — без повторных поисков: каждый стоит серверу магазина до семи запросов", async () => {
    const asked: string[] = []
    const lookup = makeOnecLookup({
      search: async (q) => {
        asked.push(q)
        return []
      },
      markError: async () => {},
    })
    expect(await lookup("шёлковый шарф")).toEqual({ ok: true, products: [] })
    expect(asked).toEqual(["шёлковый шарф"])
  })

  test("база 1С недоступна — подключение не трогаем, агент скажет, что уточнит", async () => {
    const errors: string[] = []
    const lookup = makeOnecLookup({
      search: async () => {
        throw new OnecError("unavailable")
      },
      markError: async (code) => {
        errors.push(code)
      },
    })
    expect((await lookup("jordan")).ok).toBe(false)
    expect(errors).toEqual([])
  })
})
