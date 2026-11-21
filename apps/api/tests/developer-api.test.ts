import { createHash } from "node:crypto"
import { db, schema } from "@replyra/db"
import { and, eq, gt } from "drizzle-orm"
import {
  authenticateApiKey,
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from "../src/services/api-keys"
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

// CI сознательно не имеет ключа AI Gateway: тесты с реальным вызовом модели
// пропускаем там (bun test.skipIf), как chat/knowledge, но по флагу, а не
// по имени файла — остальная поверхность API проверяется и в CI.
const HAS_AI_KEY = Boolean(process.env.AI_GATEWAY_API_KEY)

let email: string
let cookie: string
let wsId: string
let emailPaid: string
let cookiePaid: string
let wsIdPaid: string
let keyPaid: string

beforeAll(async () => {
  // Бесплатный воркспейс: API должен быть закрыт.
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const r = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Free Agent", language: "uz" }),
  })
  wsId = (await r.json()).workspaceId

  // Платный воркспейс: тариф Lite включаем напрямую в БД (как продажи в консоли).
  emailPaid = testEmail()
  cookiePaid = cookieValue((await register(emailPaid)).cookie)
  const r2 = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookiePaid },
    body: JSON.stringify({ name: "Paid Agent", language: "uz" }),
  })
  wsIdPaid = (await r2.json()).workspaceId
  await db.insert(schema.subscriptions).values({
    workspaceId: wsIdPaid,
    plan: "lite",
    status: "active",
    periodEnd: new Date(Date.now() + 30 * 86_400_000),
  })
  await db.update(schema.workspaces).set({ plan: "lite" }).where(eq(schema.workspaces.id, wsIdPaid))

  // Ключ платного воркспейса через кабинет-маршрут.
  const kr = await fetch(`${API_URL}/developer/keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookiePaid },
    body: JSON.stringify({ name: "integration bot" }),
  })
  keyPaid = ((await kr.json()) as { key: string }).key
})

afterAll(async () => {
  await cleanupByEmail(email)
  await cleanupByEmail(emailPaid)
})

test("key roundtrip: create → list shows only prefix → authenticate → revoke", async () => {
  expect(keyPaid.startsWith("rra_")).toBe(true)
  const keys = await listApiKeys(wsIdPaid)
  expect(keys[0].keyPrefix).toBe(keyPaid.slice(0, 9))

  const auth = await authenticateApiKey(`Bearer ${keyPaid}`)
  expect(auth?.workspaceId).toBe(wsIdPaid)

  await revokeApiKey(wsIdPaid, keys[0].id)
  expect(await authenticateApiKey(`Bearer ${keyPaid}`)).toBeNull()

  // Новый ключ для остальных тестов.
  const created = await createApiKey(wsIdPaid, "tests")
  expect(created.ok).toBe(true)
  if (!created.ok) throw new Error("unreachable")
  keyPaid = created.key.key
})

test("chat/completions: bad key → OpenAI-style 401", async () => {
  const res = await fetch(`${API_URL}/api/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: "Bearer rra_wrong", "Content-Type": "application/json" },
    body: JSON.stringify({ model: "replyra-1", messages: [{ role: "user", content: "Salom" }] }),
  })
  expect(res.status).toBe(401)
  const body = (await res.json()) as { error?: { code?: string } }
  expect(body.error?.code).toBe("invalid_api_key")
})

test("chat/completions: free plan → 403 plan_required", async () => {
  const created = await createApiKey(wsId, "free-tier")
  expect(created.ok).toBe(true)
  if (!created.ok) throw new Error("unreachable")
  const res = await fetch(`${API_URL}/api/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${created.key.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "Salom" }] }),
  })
  expect(res.status).toBe(403)
  const body = (await res.json()) as { error?: { code?: string } }
  expect(body.error?.code).toBe("plan_required")
})

test.skipIf(!HAS_AI_KEY)(
  "chat/completions: paid plan → OpenAI response shape + usage recorded",
  async () => {
    const res = await fetch(`${API_URL}/api/v1/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${keyPaid}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "replyra-1",
        messages: [
          { role: "system", content: "Answer with one word." },
          { role: "user", content: "Say ok" },
        ],
        max_tokens: 8,
      }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      id?: string
      object?: string
      model?: string
      choices?: Array<{ message?: { role?: string; content?: string }; finish_reason?: string }>
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
    }
    expect(body.object).toBe("chat.completion")
    expect(body.model).toBe("replyra-1")
    expect(body.choices?.[0]?.message?.role).toBe("assistant")
    expect(typeof body.choices?.[0]?.message?.content).toBe("string")
    expect((body.usage?.total_tokens ?? 0) > 0).toBe(true)
    expect(typeof body.usage?.prompt_tokens).toBe("number")
    expect(typeof body.usage?.completion_tokens).toBe("number")

    const events = await db
      .select()
      .from(schema.usageEvents)
      .where(and(eq(schema.usageEvents.workspaceId, wsIdPaid), eq(schema.usageEvents.kind, "api")))
      .orderBy(schema.usageEvents.id)
    expect(events.length).toBe(1)
    expect(events[0].qty).toBe(body.usage?.total_tokens ?? -1)
  },
)

test("chat/completions: replyra-1-pro on Lite → 403 model_not_in_plan", async () => {
  const res = await fetch(`${API_URL}/api/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${keyPaid}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "replyra-1-pro",
      messages: [{ role: "user", content: "Salom" }],
    }),
  })
  expect(res.status).toBe(403)
  const body = (await res.json()) as { error?: { code?: string } }
  expect(body.error?.code).toBe("model_not_in_plan")
})

test.skipIf(!HAS_AI_KEY)(
  "chat/completions: stream=true → SSE chunks ending with [DONE]",
  async () => {
    const res = await fetch(`${API_URL}/api/v1/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${keyPaid}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "replyra-1",
        messages: [{ role: "user", content: "Say ok" }],
        stream: true,
        max_tokens: 8,
      }),
    })
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/event-stream")
    const text = await res.text()
    expect(text.trimEnd().endsWith("data: [DONE]")).toBe(true)
    expect(text).toContain('"object":"chat.completion.chunk"')
    // usage-чанк со суммой токенов приходит перед [DONE]
    expect(text).toContain('"usage"')
    // Финальный чанк несёт finish_reason stop
    expect(text).toContain('"finish_reason":"stop"')
  },
)

test.skipIf(!HAS_AI_KEY)("token usage accumulates and keys page reports it", async () => {
  const res = await fetch(`${API_URL}/developer/keys`, {
    headers: { cookie: cookiePaid },
  })
  expect(res.status).toBe(200)
  const body = (await res.json()) as {
    keys: unknown[]
    usage?: { tokens?: number; quota?: number; plan?: string }
  }
  expect(body.usage?.plan).toBe("lite")
  expect(body.usage?.quota).toBe(2_000_000)
  expect((body.usage?.tokens ?? 0) > 0).toBe(true)

  const rows = await db
    .select()
    .from(schema.usageEvents)
    .where(
      and(
        eq(schema.usageEvents.workspaceId, wsIdPaid),
        eq(schema.usageEvents.kind, "api"),
        gt(schema.usageEvents.qty, 0),
      ),
    )
  expect(rows.length).toBeGreaterThanOrEqual(2)
})
