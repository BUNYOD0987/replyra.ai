import { db, schema } from "@replyra/db"
import { encryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { waitsForHuman as webRule } from "../../web/src/lib/waiting"
import { quotaWarning, urgentCount, waitsForHuman } from "../src/services/attention"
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
 * Колокольчик кабинета — GET /attention: что сейчас требует владельца.
 */

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let wsA: string
let agentA: string

const attention = async (cookie: string) =>
  (await fetch(`${API_URL}/attention`, { headers: { cookie } })).json()

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
  const agent = (await (
    await fetch(`${API_URL}/agents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieA },
      body: JSON.stringify({ name: "Bell Agent", language: "ru" }),
    })
  ).json()) as { id: string; workspaceId: string }
  wsA = agent.workspaceId
  agentA = agent.id
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("без входа — 401", async () => {
  expect((await fetch(`${API_URL}/attention`)).status).toBe(401)
})

test("спокойный кабинет: всё по нулям, колокольчик пуст", async () => {
  expect(await attention(cookieA)).toEqual({
    waiting: { count: 0, items: [] },
    orders: { count: 0, items: [] },
    stock: null,
    knowledgeFailed: 0,
    gaps: 0,
    quota: null,
    urgent: 0,
  })
})

test("ждут ответа только диалоги у человека, где человек ещё не ответил", async () => {
  const mk = async (
    name: string,
    status: string,
    lastRole: "user" | "assistant",
    operator = false,
  ) => {
    const [c] = await db
      .insert(schema.conversations)
      .values({
        workspaceId: wsA,
        agentId: agentA,
        channel: "telegram",
        externalChatId: name,
        contactName: name,
        status,
      })
      .returning()
    await db.insert(schema.messages).values({
      conversationId: c.id,
      role: lastRole,
      // Ответ оператора помечается в частях сообщения — как это делает кабинет.
      partsJson: JSON.stringify([
        { type: "text", text: "текст", ...(operator ? { operator: true } : {}) },
      ]),
    })
    return c.id
  }
  const waitingId = await mk("Азиз", "handoff", "user")
  // Передача человеку кончается репликой бота — такой диалог тоже ждёт.
  const botLastId = await mk("Дильноза", "handoff", "assistant")
  await mk("Бот ведёт сам", "active", "user")
  await mk("Оператор ответил", "handoff", "assistant", true)

  const data = await attention(cookieA)
  expect(data.waiting.count).toBe(2)
  expect(data.waiting.items.map((x: { id: string }) => x.id).sort()).toEqual(
    [waitingId, botLastId].sort(),
  )
  expect(data.waiting.items[0]).toMatchObject({ channel: "telegram" })
  expect(data.urgent).toBe(2)
})

test("новые заказы считаются, подтверждённые — нет; в списке три самых свежих", async () => {
  const order = (i: number, status = "new") => ({
    workspaceId: wsA,
    customerName: `Клиент ${i}`,
    items: `Шарф   шёлковый\n× ${i}`,
    status,
    createdAt: new Date(Date.now() - i * 60_000),
  })
  await db
    .insert(schema.orders)
    .values([order(1), order(2), order(3), order(4), order(5, "confirmed")])
  const data = await attention(cookieA)
  expect(data.orders.count).toBe(4)
  expect(data.orders.items).toHaveLength(3)
  // Свежий — первым; перенос строки и лишние пробелы в товарах схлопнуты.
  expect(data.orders.items[0]).toMatchObject({ customer: "Клиент 1", items: "Шарф шёлковый × 1" })
  expect(data.urgent).toBe(2 + 4)
})

test("неразобранный файл и вопросы без ответа: первое срочно, второе — совет", async () => {
  await db
    .insert(schema.knowledgeSources)
    .values({ workspaceId: wsA, type: "file", name: "broken.pdf", status: "error" })
  await db.insert(schema.knowledgeGaps).values([
    { workspaceId: wsA, query: "есть ли рассрочка", normalized: "есть ли рассрочка" },
    { workspaceId: wsA, query: "доставка в Самарканд", normalized: "доставка в самарканд" },
  ])
  const data = await attention(cookieA)
  expect(data.knowledgeFailed).toBe(1)
  expect(data.gaps).toBe(2)
  // Файл добавил единицу, пробелы базы знаний число не меняют.
  expect(data.urgent).toBe(2 + 4 + 1)
})

test("склад: отозванный доступ и сбой последней проверки видны, здоровый склад — нет", async () => {
  await db
    .insert(schema.moyskladConnections)
    .values({ workspaceId: wsA, tokenEncrypted: encryptSecret("t"), currency: "UZS" })
  // Подключён, никто не спрашивал — не проблема.
  expect((await attention(cookieA)).stock).toBeNull()

  await db.insert(schema.stockLookups).values({
    workspaceId: wsA,
    provider: "moysklad",
    query: "шарф",
    outcome: "error",
    errorCode: "unavailable",
  })
  expect((await attention(cookieA)).stock).toEqual({ state: "failing", provider: "moysklad" })

  await db
    .update(schema.moyskladConnections)
    .set({ status: "error", lastError: "invalid_key" })
    .where(eq(schema.moyskladConnections.workspaceId, wsA))
  const data = await attention(cookieA)
  expect(data.stock).toEqual({ state: "broken", provider: "moysklad" })
  expect(data.urgent).toBe(2 + 4 + 1 + 1)
})

test("чужой воркспейс ничего этого не видит", async () => {
  const data = await attention(cookieB)
  expect(data.urgent).toBe(0)
  expect(data.waiting.items).toEqual([])
  expect(data.orders.items).toEqual([])
})

test("правило «ждёт человека» в API и в кабинете одно и то же", () => {
  for (const status of ["handoff", "active", "closed"]) {
    for (const lastOperator of [true, false]) {
      expect(waitsForHuman({ status, lastOperator })).toBe(
        webRule({ status, lastRole: "user", lastOperator }),
      )
    }
  }
})

test("лимит сообщений: предупреждаем с 80 %, без лимита — никогда", () => {
  expect(quotaWarning({ used: 399, quota: 500 })).toBeNull()
  expect(quotaWarning({ used: 400, quota: 500 })).toEqual({ used: 400, quota: 500, percent: 80 })
  expect(quotaWarning({ used: 620, quota: 500 })).toEqual({ used: 620, quota: 500, percent: 124 })
  expect(quotaWarning({ used: 100000, quota: 0 })).toBeNull()
})

test("число на колокольчике: проблемы по единице, пробелы базы знаний не в счёт", () => {
  const calm = {
    waiting: { count: 0, items: [] },
    orders: { count: 0, items: [] },
    stock: null,
    knowledgeFailed: 0,
    gaps: 9,
    quota: null,
  }
  expect(urgentCount(calm)).toBe(0)
  expect(
    urgentCount({
      ...calm,
      waiting: { count: 3, items: [] },
      knowledgeFailed: 5,
      quota: { used: 9, quota: 10, percent: 90 },
      stock: { state: "broken", provider: "billz" },
    }),
  ).toBe(3 + 1 + 1 + 1)
})
