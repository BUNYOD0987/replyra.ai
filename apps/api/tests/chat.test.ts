import { db, schema } from "@replyra/db"
import { and, asc, eq } from "drizzle-orm"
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

function userMessage(text: string) {
  return {
    id: `msg-${Date.now()}`,
    role: "user",
    parts: [{ type: "text", text }],
  }
}

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)

  // User A creates an agent to chat with.
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: "Chat Agent", language: "uz" }),
  })
  agentAId = (await res.json()).id
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("POST /chat without auth → 401", async () => {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: agentAId, messages: [userMessage("Salom")] }),
  })
  expect(res.status).toBe(401)
})

test("POST /chat with a nonexistent agentId → 404", async () => {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ agentId: "does-not-exist", messages: [userMessage("Salom")] }),
  })
  expect(res.status).toBe(404)
})

test("POST /chat with another workspace's agent → 404 (isolation)", async () => {
  // User B tries to chat with User A's agent.
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieB },
    body: JSON.stringify({ agentId: agentAId, messages: [userMessage("Salom")] }),
  })
  expect(res.status).toBe(404)
})

// Real model call — only runs when the AI Gateway key is configured.
test.skipIf(!process.env.AI_GATEWAY_API_KEY)("POST /chat with own agent → SSE stream", async () => {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ agentId: agentAId, messages: [userMessage("Salom, qisqa javob ber")] }),
  })
  expect(res.ok).toBe(true)
  expect(res.headers.get("content-type") ?? "").toContain("text/event-stream")

  const body = await res.text()
  expect(body).toContain("data:")
})

// Кривое тело — ошибка клиента, а не сбой сервера. До 08.09 ZodError из
// validateUIMessages уходил в общий обработчик: клиент получал 500 "internal"
// и не понимал, что не так, а в лог летел стектрейс библиотеки на каждый
// такой запрос. Формат {role, content} — самый частый способ ошибиться:
// так выглядят сообщения OpenAI, но AI SDK ждёт UIMessage с parts.
test("POST /chat со старым форматом сообщений → 400, а не 500", async () => {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({
      agentId: agentAId,
      messages: [{ role: "user", content: "Salom" }],
    }),
  })
  expect(res.status).toBe(400)
  expect(await res.json()).toEqual({ error: "invalid_messages" })
})

test("POST /chat с мусором вместо сообщения → 400", async () => {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ agentId: agentAId, messages: ["не-объект"] }),
  })
  expect(res.status).toBe(400)
})

test("GET /chat/history: без входа 401, чужой агент 404", async () => {
  const anon = await fetch(`${API_URL}/chat/history?agentId=${agentAId}`)
  expect(anon.status).toBe(401)
  const foreign = await fetch(`${API_URL}/chat/history?agentId=${agentAId}`, {
    headers: { cookie: cookieB },
  })
  expect(foreign.status).toBe(404)
})

/** Сообщения песочного диалога агента в порядке записи. */
async function sandboxRows(agentId: string) {
  const [conv] = await db
    .select({ id: schema.conversations.id })
    .from(schema.conversations)
    .where(and(eq(schema.conversations.agentId, agentId), eq(schema.conversations.channel, "web")))
  if (!conv) return []
  return db
    .select({ role: schema.messages.role })
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conv.id))
    .orderBy(asc(schema.messages.createdAt))
}

/** Ответ пишется в onFinish уже после конца потока — ждём, а не угадываем. */
async function waitRows(agentId: string, n: number) {
  for (let i = 0; i < 50; i++) {
    const rows = await sandboxRows(agentId)
    if (rows.length >= n) return rows
    await new Promise((r) => setTimeout(r, 200))
  }
  return sandboxRows(agentId)
}

/**
 * «Ответить заново» не дублирует вопрос в «Диалогах», а история песочницы
 * переживает перезагрузку страницы. Два настоящих вызова модели.
 */
test.skipIf(!process.env.AI_GATEWAY_API_KEY)(
  "песочница: переспрос не пишет вопрос второй раз, история отдаётся после F5",
  async () => {
    // Свой агент у B: песочный диалог агента A уже тронут тестом выше.
    const created = await fetch(`${API_URL}/agents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieB },
      body: JSON.stringify({ name: "Sandbox Agent", language: "uz" }),
    })
    expect(created.status).toBe(201)
    const agentId = ((await created.json()) as { id: string }).id
    const question = userMessage("Salom, bir soʻz bilan javob ber")
    const ask = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieB },
      body: JSON.stringify({ agentId, messages: [question], trigger: "submit-message" }),
    })
    expect(ask.ok).toBe(true)
    // Флаг опоры на базу знаний приезжает в начале ответа; базы нет — false.
    expect(await ask.text()).toContain('"messageMetadata":{"grounded":false}')
    expect((await waitRows(agentId, 2)).map((r) => r.role)).toEqual(["user", "assistant"])

    const again = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieB },
      body: JSON.stringify({
        agentId,
        messages: [question],
        trigger: "regenerate-message",
      }),
    })
    expect(again.ok).toBe(true)
    await again.text()
    expect((await waitRows(agentId, 3)).map((r) => r.role)).toEqual([
      "user",
      "assistant",
      "assistant",
    ])

    const history = await fetch(`${API_URL}/chat/history?agentId=${agentId}`, {
      headers: { cookie: cookieB },
    })
    expect(history.status).toBe(200)
    const { messages } = (await history.json()) as {
      messages: { role: string; parts: { type: string; text: string }[] }[]
    }
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "assistant"])
    expect(messages[0].parts).toEqual([{ type: "text", text: "Salom, bir soʻz bilan javob ber" }])
    // Только текст — восстановленная история должна проходить validateUIMessages:
    // следующий вопрос после F5 уходит вместе с ней.
    for (const m of messages) expect(m.parts.every((p) => p.type === "text")).toBe(true)
    const next = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieB },
      body: JSON.stringify({
        agentId,
        messages: [...messages, userMessage("Rahmat")],
        trigger: "submit-message",
      }),
    })
    expect(next.status).toBe(200)
    await next.text()
  },
  60_000,
)
