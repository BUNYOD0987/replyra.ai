import { db, schema } from "@replyra/db"
import { encryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { parseStockWindow, stockHealthState } from "../src/services/stock-monitor"
import {
  API_URL,
  afterAll,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers"

/**
 * Страница «Склад» — GET /stock/overview: здоровье подключения и спрос на
 * товары по журналу проверок, которые агент делает в складской системе.
 */

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let wsA: string

const overview = async (cookie: string, days?: number) =>
  (
    await fetch(`${API_URL}/stock/overview${days ? `?days=${days}` : ""}`, { headers: { cookie } })
  ).json()

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000)

type Row = Partial<typeof schema.stockLookups.$inferInsert> & { query: string }
const lookup = (row: Row) => ({
  workspaceId: wsA,
  provider: "moysklad",
  outcome: "found",
  foundCount: 1,
  durationMs: 200,
  ...row,
})

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
  const agent = (await (
    await fetch(`${API_URL}/agents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieA },
      body: JSON.stringify({ name: "Stock Agent", language: "ru" }),
    })
  ).json()) as { workspaceId: string }
  wsA = agent.workspaceId
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("без входа — 401", async () => {
  expect((await fetch(`${API_URL}/stock/overview`)).status).toBe(401)
})

test("склад не подключён: состояние disconnected, пустые списки, график на всё окно", async () => {
  const data = await overview(cookieA)
  expect(data.days).toBe(30)
  expect(data.connections).toEqual([])
  expect(data.health.state).toBe("disconnected")
  expect(data.totals).toEqual({
    checks: 0,
    found: 0,
    notFound: 0,
    errors: 0,
    outOfStock: 0,
    avgMs: null,
  })
  expect(data.trend).toHaveLength(30)
  expect(data.topProducts).toEqual([])
  expect(data.recent).toEqual([])
})

test("подключён, но никто не спрашивал — idle, а не «всё хорошо»", async () => {
  await db.insert(schema.moyskladConnections).values({
    workspaceId: wsA,
    tokenEncrypted: encryptSecret("test-token"),
    currency: "UZS",
  })
  const data = await overview(cookieA)
  expect(data.connections).toHaveLength(1)
  expect(data.connections[0]).toMatchObject({
    provider: "moysklad",
    status: "active",
    lastError: null,
  })
  expect(data.health.state).toBe("idle")
})

test("спрос считается по клиентам: итоги, «чаще всего», «нет в наличии», «заканчивается», «не нашли»", async () => {
  await db.insert(schema.stockLookups).values([
    // Шарф: спрашивали трижды, сейчас осталось 2 — и «чаще всего», и «заканчивается».
    lookup({
      query: "шарф",
      topName: "Шарф шёлковый",
      topStock: 9,
      topPrice: 120000,
      topCurrency: "UZS",
      availability: "in",
      createdAt: minutesAgo(300),
    }),
    lookup({
      query: "шарф шелк",
      topName: "Шарф шёлковый",
      topStock: 5,
      topPrice: 120000,
      topCurrency: "UZS",
      availability: "in",
      createdAt: minutesAgo(200),
    }),
    lookup({
      query: "шёлковый шарф",
      topName: "Шарф шёлковый",
      topStock: 2,
      topPrice: 110000,
      topCurrency: "UZS",
      availability: "in",
      createdAt: minutesAgo(100),
    }),
    // Кеды: кончились, спрашивали дважды.
    lookup({
      query: "кеды 42",
      topName: "Кеды белые",
      topStock: 0,
      topPrice: 300000,
      topCurrency: "UZS",
      availability: "out",
      createdAt: minutesAgo(90),
    }),
    lookup({
      query: "кеды",
      topName: "Кеды белые",
      topStock: 0,
      topPrice: 300000,
      topCurrency: "UZS",
      availability: "out",
      createdAt: minutesAgo(80),
    }),
    // Сумка: была «нет», потом завезли — в «нет в наличии» её быть не должно.
    lookup({
      query: "сумка",
      topName: "Сумка",
      topStock: 0,
      availability: "out",
      createdAt: minutesAgo(70),
    }),
    lookup({
      query: "сумка",
      topName: "Сумка",
      topStock: 14,
      availability: "in",
      createdAt: minutesAgo(60),
    }),
    // Диван: остаток неизвестен — ни «нет в наличии», ни «заканчивается».
    lookup({
      query: "диван",
      topName: "Диван",
      topStock: null,
      availability: "unknown",
      createdAt: minutesAgo(50),
    }),
    // Не нашлось: один и тот же запрос в разном регистре — одна строка.
    lookup({ query: "Пальто", outcome: "not_found", foundCount: 0, createdAt: minutesAgo(40) }),
    lookup({ query: "пальто", outcome: "not_found", foundCount: 0, createdAt: minutesAgo(30) }),
    // Проверка владельца из песочницы — в спрос не идёт.
    lookup({
      query: "тест владельца",
      topName: "Шарф шёлковый",
      topStock: 2,
      availability: "in",
      sandbox: true,
      createdAt: minutesAgo(20),
    }),
    // Старше окна в 7 дней, но внутри 30.
    lookup({
      query: "плед",
      topName: "Плед",
      topStock: 30,
      availability: "in",
      createdAt: minutesAgo(60 * 24 * 12),
    }),
  ])

  const data = await overview(cookieA, 7)
  expect(data.days).toBe(7)
  expect(data.totals).toMatchObject({
    checks: 10,
    found: 8,
    notFound: 2,
    errors: 0,
    outOfStock: 3,
    avgMs: 200,
  })
  expect(data.trend).toHaveLength(7)
  expect(data.trend.reduce((s: number, d: { checks: number }) => s + d.checks, 0)).toBe(10)

  expect(data.topProducts[0]).toMatchObject({
    name: "Шарф шёлковый",
    checks: 3,
    stock: 2,
    price: 110000,
    currency: "UZS",
  })
  expect(data.topProducts.map((p: { name: string }) => p.name)).not.toContain("Плед")

  expect(data.outOfStock).toEqual([expect.objectContaining({ name: "Кеды белые", checks: 2 })])
  expect(data.lowStock).toEqual([expect.objectContaining({ name: "Шарф шёлковый", stock: 2 })])
  expect(data.notFound).toEqual([expect.objectContaining({ query: "пальто", checks: 2 })])

  // Лента последних проверок показывает всё, включая песочницу — с пометкой.
  expect(data.recent[0]).toMatchObject({ query: "тест владельца", sandbox: true })
  expect(data.health.state).toBe("ok")
  expect(data.health.checks24h).toBe(11)

  // Окно в 30 дней захватывает и плед.
  const wide = await overview(cookieA, 30)
  expect(wide.totals.checks).toBe(11)
  expect(wide.topProducts.map((p: { name: string }) => p.name)).toContain("Плед")
})

test("последняя проверка не удалась — failing с кодом отказа; ошибки видны в итогах", async () => {
  await db.insert(schema.stockLookups).values(
    lookup({
      query: "шапка",
      outcome: "error",
      errorCode: "rate_limited",
      foundCount: 0,
      createdAt: minutesAgo(1),
    }),
  )
  const data = await overview(cookieA, 7)
  expect(data.health).toMatchObject({
    state: "failing",
    lastErrorCode: "rate_limited",
    errors24h: 1,
  })
  expect(data.totals.errors).toBe(1)
  // Время ответа считается только по удавшимся проверкам.
  expect(data.totals.avgMs).toBe(200)
})

test("доступ отозван — broken, что бы ни говорил журнал", async () => {
  await db
    .update(schema.moyskladConnections)
    .set({ status: "error", lastError: "invalid_key" })
    .where(eq(schema.moyskladConnections.workspaceId, wsA))
  const data = await overview(cookieA)
  expect(data.health.state).toBe("broken")
  expect(data.connections[0]).toMatchObject({ status: "error", lastError: "invalid_key" })
})

test("чужой воркспейс не видит ни подключения, ни проверок", async () => {
  const data = await overview(cookieB, 90)
  expect(data.connections).toEqual([])
  expect(data.totals.checks).toBe(0)
  expect(data.recent).toEqual([])
  expect(data.health.state).toBe("disconnected")
})

test("окно — только 7, 30 или 90 дней; всё остальное — 30", () => {
  expect(parseStockWindow("7")).toBe(7)
  expect(parseStockWindow("90")).toBe(90)
  expect(parseStockWindow("365")).toBe(30)
  expect(parseStockWindow(undefined)).toBe(30)
  expect(parseStockWindow("abc")).toBe(30)
})

test("состояние подключения: порядок правил", () => {
  const active = [{ status: "active" }]
  expect(stockHealthState({ connections: [], lastOkAt: null, lastErrorAt: null })).toBe(
    "disconnected",
  )
  expect(
    stockHealthState({
      connections: [{ status: "error" }],
      lastOkAt: "2026-11-01",
      lastErrorAt: null,
    }),
  ).toBe("broken")
  expect(stockHealthState({ connections: active, lastOkAt: null, lastErrorAt: null })).toBe("idle")
  expect(
    stockHealthState({
      connections: active,
      lastOkAt: null,
      lastErrorAt: "2026-11-02T00:00:00.000Z",
    }),
  ).toBe("failing")
  expect(
    stockHealthState({
      connections: active,
      lastOkAt: "2026-11-01T00:00:00.000Z",
      lastErrorAt: "2026-11-02T00:00:00.000Z",
    }),
  ).toBe("failing")
  // После сбоя склад снова ответил — тревога снята.
  expect(
    stockHealthState({
      connections: active,
      lastOkAt: "2026-11-03T00:00:00.000Z",
      lastErrorAt: "2026-11-02T00:00:00.000Z",
    }),
  ).toBe("ok")
  // Одно из двух подключений живо — агент работает через него.
  expect(
    stockHealthState({
      connections: [{ status: "error" }, { status: "active" }],
      lastOkAt: null,
      lastErrorAt: null,
    }),
  ).toBe("idle")
})
