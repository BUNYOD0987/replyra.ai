import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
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

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let agentAId: string

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  const regA = await register(emailA)
  cookieA = cookieValue(regA.cookie)
  const regB = await register(emailB)
  cookieB = cookieValue(regB.cookie)
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("user A creates an agent", async () => {
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: "Agent Alpha", language: "uz" }),
  })
  const data = await res.json()
  expect(res.status).toBe(201)
  expect(data.name).toBe("Agent Alpha")
  agentAId = data.id
})

test("user A sees their own agent in the list", async () => {
  const res = await fetch(`${API_URL}/agents`, { headers: { cookie: cookieA } })
  const data = await res.json()
  expect(res.status).toBe(200)
  expect(data.some((a: { id: string }) => a.id === agentAId)).toBe(true)
})

test("user B does NOT see user A's agent (workspace isolation)", async () => {
  const res = await fetch(`${API_URL}/agents`, { headers: { cookie: cookieB } })
  const data = await res.json()
  expect(res.status).toBe(200)
  expect(data.some((a: { id: string }) => a.id === agentAId)).toBe(false)
})

test("user B cannot fetch user A's agent by id (404)", async () => {
  const res = await fetch(`${API_URL}/agents/${agentAId}`, { headers: { cookie: cookieB } })
  expect(res.status).toBe(404)
})

test("user B cannot delete user A's agent", async () => {
  const res = await fetch(`${API_URL}/agents/${agentAId}`, {
    method: "DELETE",
    headers: { cookie: cookieB },
  })
  // Should be 404 (agent not in B's workspace) — not 204.
  expect([403, 404]).toContain(res.status)
})

/**
 * Удаление агента каскадом стирает все его диалоги — раньше молча: без каналов
 * API удалял сразу, а подтверждение в кабинете говорило только о «настройках».
 */
test("агент с диалогами не удаляется без force: 409 с числом диалогов", async () => {
  const create = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieB },
    body: JSON.stringify({ name: "Agent With History", language: "ru" }),
  })
  // B — у него агентов нет, лимит тарифа не мешает.
  expect(create.status).toBe(201)
  const agent = (await create.json()) as { id: string; workspaceId: string }
  await db
    .insert(schema.conversations)
    .values({ workspaceId: agent.workspaceId, agentId: agent.id, channel: "web" })

  const first = await fetch(`${API_URL}/agents/${agent.id}`, {
    method: "DELETE",
    headers: { cookie: cookieB },
  })
  expect(first.status).toBe(409)
  expect(await first.json()).toEqual({
    error: "agent_has_history",
    channels: 0,
    conversations: 1,
  })
  // История на месте, пока владелец не подтвердил.
  const kept = await db
    .select()
    .from(schema.conversations)
    .where(eq(schema.conversations.agentId, agent.id))
  expect(kept).toHaveLength(1)

  const forced = await fetch(`${API_URL}/agents/${agent.id}?force=true`, {
    method: "DELETE",
    headers: { cookie: cookieB },
  })
  expect(forced.status).toBe(204)
})

test("агент без диалогов и каналов удаляется сразу", async () => {
  const create = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieB },
    body: JSON.stringify({ name: "Empty Agent", language: "ru" }),
  })
  expect(create.status).toBe(201)
  const agent = (await create.json()) as { id: string }
  const res = await fetch(`${API_URL}/agents/${agent.id}`, {
    method: "DELETE",
    headers: { cookie: cookieB },
  })
  expect(res.status).toBe(204)
})

test("unauthenticated request → 401", async () => {
  const res = await fetch(`${API_URL}/agents`)
  expect(res.status).toBe(401)
})
