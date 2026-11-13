import { db, schema } from "@replyra/db"
import { parseLeadFilter } from "../src/services/conversations"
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
 * Лиды на странице CRM — GET /conversations/leads: диалоги клиентов с
 * фильтрами по источнику, агенту и периоду.
 */

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let agent1: string
let agent2: string

const leads = async (cookie: string, qs = "") =>
  (await (await fetch(`${API_URL}/conversations/leads${qs}`, { headers: { cookie } })).json()) as {
    items: { contactName: string | null; channel: string; agentName: string }[]
    total: number
  }
const names = (r: { items: { contactName: string | null }[] }) =>
  r.items.map((x) => x.contactName).sort()

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
  const mkAgent = async (name: string) =>
    (await (
      await fetch(`${API_URL}/agents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieA },
        body: JSON.stringify({ name, language: "ru" }),
      })
    ).json()) as { id: string; workspaceId: string }
  const a1 = await mkAgent("Продажи")
  agent1 = a1.id
  // Второй агент — прямо в базу: тариф теста допускает одного.
  const [a2] = await db
    .insert(schema.agents)
    .values({ workspaceId: a1.workspaceId, name: "Опт" })
    .returning()
  agent2 = a2.id
  const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 3600 * 1000)
  const row = (name: string, channel: string, agentId: string, d: number) => ({
    workspaceId: a1.workspaceId,
    agentId,
    channel,
    externalChatId: name,
    contactName: name,
    startedAt: daysAgo(d),
    lastMessageAt: daysAgo(d),
  })
  await db
    .insert(schema.conversations)
    .values([
      row("Азиз", "telegram", agent1, 1),
      row("Саида", "telegram", agent2, 10),
      row("Тимур", "instagram", agent1, 40),
      row("Гость сайта", "widget", agent1, 100),
      row("Песочница", "web", agent1, 0),
    ])
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("без входа — 401", async () => {
  expect((await fetch(`${API_URL}/conversations/leads`)).status).toBe(401)
})

test("без фильтров: все клиенты, песочница в лиды не попадает", async () => {
  const r = await leads(cookieA)
  expect(r.total).toBe(4)
  expect(names(r)).toEqual(["Азиз", "Гость сайта", "Саида", "Тимур"])
  // Свежие сверху.
  expect(r.items[0].contactName).toBe("Азиз")
})

test("фильтр по источнику, агенту и периоду — по отдельности и вместе", async () => {
  expect(names(await leads(cookieA, "?channel=telegram"))).toEqual(["Азиз", "Саида"])
  expect(names(await leads(cookieA, `?agentId=${agent2}`))).toEqual(["Саида"])
  expect(names(await leads(cookieA, "?days=7"))).toEqual(["Азиз"])
  expect(names(await leads(cookieA, "?days=30"))).toEqual(["Азиз", "Саида"])
  expect(names(await leads(cookieA, "?days=90"))).toEqual(["Азиз", "Саида", "Тимур"])
  const both = await leads(cookieA, `?channel=telegram&agentId=${agent1}&days=30`)
  expect(names(both)).toEqual(["Азиз"])
  expect(both.total).toBe(1)
})

test("total — всего под фильтром, а не на странице; страницы не пересекаются", async () => {
  const first = await leads(cookieA, "?limit=3")
  const second = await leads(cookieA, "?limit=3&offset=3")
  expect(first.items).toHaveLength(3)
  expect(first.total).toBe(4)
  expect(second.items).toHaveLength(1)
  expect(names({ items: [...first.items, ...second.items] })).toEqual([
    "Азиз",
    "Гость сайта",
    "Саида",
    "Тимур",
  ])
})

test("незнакомые значения фильтра отбрасываются, песочницу источником выбрать нельзя", async () => {
  expect((await leads(cookieA, "?channel=fax&days=365")).total).toBe(4)
  expect((await leads(cookieA, "?channel=web")).total).toBe(4)
  expect(parseLeadFilter({ channel: "web", days: "abc", agentId: "x".repeat(65) })).toEqual({
    channel: undefined,
    agentId: undefined,
    sinceDays: undefined,
    customersOnly: true,
  })
  expect(parseLeadFilter({ channel: "instagram", days: "30", agentId: "a1" })).toEqual({
    channel: "instagram",
    agentId: "a1",
    sinceDays: 30,
    customersOnly: true,
  })
})

test("чужой воркспейс лидов не видит, даже зная id агента", async () => {
  expect(await leads(cookieB)).toEqual({ items: [], total: 0 })
  expect(await leads(cookieB, `?agentId=${agent1}`)).toEqual({ items: [], total: 0 })
})
