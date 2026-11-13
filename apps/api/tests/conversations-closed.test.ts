import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { isClosed } from "../src/services/conversations"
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
 * «Закрытые» в диалогах: владелец закрывает решённый вопрос, диалог уходит из
 * общего списка и сам возвращается, когда клиент пишет снова.
 */

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let convId: string

const setClosed = (cookie: string, id: string, closed: boolean) =>
  fetch(`${API_URL}/conversations/${id}/closed`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ closed }),
  })
const listed = async (cookie: string) =>
  (await (await fetch(`${API_URL}/conversations?limit=50`, { headers: { cookie } })).json()) as {
    id: string
    closed: boolean
    status: string
  }[]

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
  const agent = (await (
    await fetch(`${API_URL}/agents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieA },
      body: JSON.stringify({ name: "Closed Agent", language: "ru" }),
    })
  ).json()) as { id: string; workspaceId: string }
  const [c] = await db
    .insert(schema.conversations)
    .values({
      workspaceId: agent.workspaceId,
      agentId: agent.id,
      channel: "telegram",
      externalChatId: "closed-1",
      contactName: "Азиз",
      status: "handoff",
    })
    .returning()
  convId = c.id
  await db.insert(schema.messages).values({
    conversationId: convId,
    role: "user",
    partsJson: JSON.stringify([{ type: "text", text: "Спасибо, всё понял" }]),
  })
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("без входа — 401; новый диалог не закрыт", async () => {
  const res = await fetch(`${API_URL}/conversations/${convId}/closed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ closed: true }),
  })
  expect(res.status).toBe(401)
  expect((await listed(cookieA))[0]).toMatchObject({ id: convId, closed: false, status: "handoff" })
})

test("закрытие: диалог помечен закрытым и возвращён агенту", async () => {
  const res = await setClosed(cookieA, convId, true)
  expect(res.status).toBe(200)
  // Был у человека — после «вопрос решён» следующий вопрос встретит бот.
  expect(await res.json()).toEqual({ closed: true, status: "active" })
  expect((await listed(cookieA))[0]).toMatchObject({ id: convId, closed: true, status: "active" })
})

test("клиент написал снова — диалог сам возвращается в работу", async () => {
  // Так каналы и сохраняют сообщение: строка в messages и сдвиг lastMessageAt.
  await db.insert(schema.messages).values({
    conversationId: convId,
    role: "user",
    partsJson: JSON.stringify([{ type: "text", text: "А доставка есть?" }]),
  })
  await db
    .update(schema.conversations)
    .set({ lastMessageAt: new Date(Date.now() + 1000) })
    .where(eq(schema.conversations.id, convId))
  expect((await listed(cookieA))[0]).toMatchObject({ id: convId, closed: false })
})

test("вернуть в работу вручную; повторное закрытие и открытие не ломаются", async () => {
  expect(await (await setClosed(cookieA, convId, true)).json()).toMatchObject({ closed: true })
  expect(await (await setClosed(cookieA, convId, true)).json()).toMatchObject({ closed: true })
  expect(await (await setClosed(cookieA, convId, false)).json()).toMatchObject({ closed: false })
  expect(await (await setClosed(cookieA, convId, false)).json()).toMatchObject({ closed: false })
  expect((await listed(cookieA))[0].closed).toBe(false)
})

test("чужой воркспейс закрыть диалог не может — 404, и диалог не закрыт", async () => {
  expect((await setClosed(cookieB, convId, true)).status).toBe(404)
  expect((await listed(cookieA))[0].closed).toBe(false)
  expect((await setClosed(cookieA, "нет-такого", true)).status).toBe(404)
})

test("правило закрытости: отметка не раньше последнего сообщения", () => {
  const t0 = new Date("2026-11-13T10:00:00Z")
  const later = new Date("2026-11-13T10:05:00Z")
  expect(isClosed(null, t0)).toBe(false)
  expect(isClosed(later, t0)).toBe(true)
  expect(isClosed(t0, t0)).toBe(true)
  // Сообщение пришло после закрытия — диалог снова открыт.
  expect(isClosed(t0, later)).toBe(false)
})
