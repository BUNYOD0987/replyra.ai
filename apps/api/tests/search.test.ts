import { db, schema } from "@replyra/db"
import { searchPattern } from "../src/services/search"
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

/** Поиск по кабинету (⌘K) — GET /search. */

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string

const search = async (cookie: string, q: string) =>
  (await (
    await fetch(`${API_URL}/search?q=${encodeURIComponent(q)}`, { headers: { cookie } })
  ).json()) as {
    agents: { name: string }[]
    conversations: { name: string | null; channel: string }[]
    orders: { customer: string | null; items: string }[]
    knowledge: { name: string }[]
  }

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
  const agent = (await (
    await fetch(`${API_URL}/agents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieA },
      body: JSON.stringify({ name: "Атлас — продажи", language: "ru" }),
    })
  ).json()) as { id: string; workspaceId: string }
  const ws = agent.workspaceId
  await db.insert(schema.conversations).values([
    {
      workspaceId: ws,
      agentId: agent.id,
      channel: "telegram",
      externalChatId: "1",
      contactName: "Азиз Каримов",
      contactUsername: "aziz_k",
    },
    {
      workspaceId: ws,
      agentId: agent.id,
      channel: "instagram",
      externalChatId: "2",
      contactName: "100% хлопок",
    },
    { workspaceId: ws, agentId: agent.id, channel: "web", contactName: "Азиз из песочницы" },
  ])
  await db.insert(schema.orders).values([
    { workspaceId: ws, customerName: "Саида", phone: "+998901234567", items: "Шарф шёлковый × 2" },
    { workspaceId: ws, customerName: "Тимур", items: "Атласная лента" },
  ])
  await db.insert(schema.knowledgeSources).values([
    { workspaceId: ws, type: "file", name: "Прайс Атлас.xlsx", status: "ready" },
    { workspaceId: ws, type: "text", name: "О компании", status: "ready" },
  ])
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("без входа — 401", async () => {
  expect((await fetch(`${API_URL}/search?q=атлас`)).status).toBe(401)
})

test("одно слово находит агента, заказ и источник базы знаний — без учёта регистра", async () => {
  const r = await search(cookieA, "АТЛАС")
  expect(r.agents.map((x) => x.name)).toEqual(["Атлас — продажи"])
  expect(r.orders.map((x) => x.items)).toEqual(["Атласная лента"])
  expect(r.knowledge.map((x) => x.name)).toEqual(["Прайс Атлас.xlsx"])
  expect(r.conversations).toEqual([])
})

test("клиент находится по имени и по нику; песочница в поиск не попадает", async () => {
  expect((await search(cookieA, "азиз")).conversations).toEqual([
    expect.objectContaining({ name: "Азиз Каримов", channel: "telegram" }),
  ])
  expect((await search(cookieA, "aziz_k")).conversations).toHaveLength(1)
})

test("заказ находится по телефону и по товару", async () => {
  expect((await search(cookieA, "90123")).orders.map((x) => x.customer)).toEqual(["Саида"])
  expect((await search(cookieA, "шёлков")).orders.map((x) => x.customer)).toEqual(["Саида"])
})

test("знаки % и _ ищутся буквально, а не «что угодно»", async () => {
  const percent = await search(cookieA, "100%")
  expect(percent.conversations.map((x) => x.name)).toEqual(["100% хлопок"])
  // «__» как шаблон совпал бы с любыми двумя символами — то есть со всем.
  const under = await search(cookieA, "__")
  expect(under.agents).toEqual([])
  expect(under.orders).toEqual([])
  // А настоящий символ подчёркивания находится: он есть в нике.
  expect((await search(cookieA, "z_k")).conversations).toHaveLength(1)
})

test("короче двух символов и пустой запрос — пустой ответ, а не весь кабинет", async () => {
  const empty = { agents: [], conversations: [], orders: [], knowledge: [] }
  expect(await search(cookieA, "а")).toEqual(empty)
  expect(await search(cookieA, "   ")).toEqual(empty)
  expect(await (await fetch(`${API_URL}/search`, { headers: { cookie: cookieA } })).json()).toEqual(
    empty,
  )
})

test("чужой воркспейс ничего не находит", async () => {
  const r = await search(cookieB, "атлас")
  expect(r).toEqual({ agents: [], conversations: [], orders: [], knowledge: [] })
})

test("шаблон поиска: экранирование и обрезка", () => {
  expect(searchPattern(" шарф ")).toBe("%шарф%")
  expect(searchPattern("а")).toBeNull()
  expect(searchPattern("50%_скидка\\")).toBe("%50\\%\\_скидка\\\\%")
  expect(searchPattern("я".repeat(200))).toBe(`%${"я".repeat(80)}%`)
})
