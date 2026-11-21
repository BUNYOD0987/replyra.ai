import { createHmac } from "node:crypto"
import { type WebhookToolDef, attachWebhookTools, webhookTool } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import type { ToolSet } from "ai"
import { and, eq } from "drizzle-orm"
import {
  type AgentToolInput,
  createAgentTool,
  deleteAgentTool,
  getAgentTool,
  listAgentTools,
  updateAgentTool,
  validateAgentToolInput,
} from "../src/services/agent-tools"
import {
  afterAll,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers"

let email: string
let cookie: string
let wsId: string
let agentId: string

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const res = await fetch("http://localhost:3002/agents", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Tools Agent", language: "uz" }),
  })
  const created = await res.json()
  agentId = created.id
  const agent = await db.select().from(schema.agents).where(eq(schema.agents.id, agentId)).limit(1)
  wsId = agent[0].workspaceId
})

afterAll(async () => {
  await cleanupByEmail(email)
})

const GOOD: AgentToolInput = {
  name: "check_booking",
  description: "Looks up a booking by order id and returns its status",
  url: "https://api.example.uz/bookings",
}

test("validateAgentToolInput rejects bad names, urls and JSON fields", () => {
  expect(validateAgentToolInput({ ...GOOD, name: "не то" }, false)).toBe("invalid_name")
  expect(validateAgentToolInput({ ...GOOD, url: "example.uz" }, false)).toBe("invalid_url")
  expect(validateAgentToolInput({ ...GOOD, method: "DELETE" }, false)).toBe("invalid_method")
  expect(validateAgentToolInput({ ...GOOD, headersJson: "not json" }, false)).toBe(
    "invalid_headersJson",
  )
  expect(validateAgentToolInput({ ...GOOD, parametersJson: '{"type":"string"}' }, false)).toBe(
    "invalid_parametersJson",
  )
  // Валидный вход проходит.
  expect(validateAgentToolInput(GOOD, false)).toBeNull()
  // PATCH: незаполненные поля разрешены, но заполненные всё равно проверяются.
  expect(validateAgentToolInput({}, true)).toBeNull()
  expect(validateAgentToolInput({ url: "ftp://x" }, true)).toBe("invalid_url")
})

test("createAgentTool stores the tool; duplicate name and limit are rejected", async () => {
  const created = await createAgentTool(wsId, agentId, GOOD)
  expect(created.ok).toBe(true)
  if (!created.ok) throw new Error("unreachable")

  const dup = await createAgentTool(wsId, agentId, GOOD)
  expect(dup.ok).toBe(false)
  if (dup.ok) throw new Error("unreachable")
  expect(dup.error).toBe("duplicate_name")

  for (let i = 1; i <= 9; i++) {
    const r = await createAgentTool(wsId, agentId, { ...GOOD, name: `tool_${i}` })
    expect(r.ok).toBe(true)
  }
  const overflow = await createAgentTool(wsId, agentId, { ...GOOD, name: "tool_overflow" })
  expect(overflow.ok).toBe(false)
  if (overflow.ok) throw new Error("unreachable")
  expect(overflow.error).toBe("tool_limit_reached")

  const tools = await listAgentTools(wsId, agentId)
  expect(tools.length).toBe(10)
  expect(tools.every((t) => t.workspaceId === wsId && t.agentId === agentId)).toBe(true)
})

test("updateAgentTool and getAgentTool touch only this agent's tools", async () => {
  const tools = await listAgentTools(wsId, agentId)
  const first = tools[0]
  const updated = await updateAgentTool(wsId, agentId, first.id, { enabled: false })
  expect(updated?.enabled).toBe(false)
  expect((await getAgentTool(wsId, agentId, first.id))?.enabled).toBe(false)
  // Чужой toolId (несуществующий) → null, не падение.
  expect(await getAgentTool(wsId, agentId, "no-such-id")).toBeNull()
})

test("deleteAgentTool removes the row", async () => {
  const tools = await listAgentTools(wsId, agentId)
  const target = tools[tools.length - 1]
  expect(await deleteAgentTool(wsId, agentId, target.id)).not.toBeNull()
  expect((await listAgentTools(wsId, agentId)).length).toBe(9)
})

test("attachWebhookTools filters invalid names and never overrides built-ins", () => {
  const defs: WebhookToolDef[] = [
    {
      name: "check_booking",
      description: "d",
      method: "POST",
      url: "https://x",
      headersJson: null,
      parametersJson: null,
      enabled: true,
    },
    // Плохое имя — модель не увидит такой ключ.
    {
      name: "не то",
      description: "d",
      method: "POST",
      url: "https://x",
      headersJson: null,
      parametersJson: null,
      enabled: true,
    },
  ]
  const tools: ToolSet = { requestHuman: { existing: true } as never }
  attachWebhookTools(tools, defs, { conversationId: "c1", channel: "telegram" })
  expect(Object.keys(tools).sort()).toEqual(["check_booking", "requestHuman"])
})

test("webhook tool calls the owner's endpoint with conversation context", async () => {
  // Локальный приёмник: смотрим, что реально пришло.
  let received: { body: string; auth: string | undefined } | null = null
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      received = { body: await req.text(), auth: req.headers.get("authorization") ?? undefined }
      return Response.json({ status: "found" })
    },
  })

  const tool = webhookTool(
    {
      name: "check_booking",
      description: "d",
      method: "POST",
      url: `http://127.0.0.1:${server.port}/hook`,
      headersJson: '{"Authorization": "Bearer test-token"}',
      parametersJson: '{"type":"object","properties":{"order_id":{"type":"string"}}}',
      enabled: true,
    },
    { conversationId: "conv-1", channel: "telegram" },
  )

  // Динамический инструмент: исполняем по контракту execute(input, options).
  const out = (await tool.execute?.(
    { order_id: "A-777" },
    {
      toolCallId: "t1",
      abortSignal: new AbortController().signal,
      messages: [] as never,
      context: {},
    },
  )) as { status?: number; body?: string; error?: string }

  expect(out.status).toBe(200)
  expect(out.body).toContain('"status":"found"')
  const got = received as { body: string; auth: string | undefined } | null
  expect(got?.auth).toBe("Bearer test-token")
  const parsed = JSON.parse(got?.body ?? "{}")
  expect(parsed.order_id).toBe("A-777")
  expect(parsed.conversationId).toBe("conv-1")
  expect(parsed.channel).toBe("telegram")

  await server.stop(true)
})

test("webhook tool returns the error as data instead of throwing", async () => {
  const tool = webhookTool(
    {
      name: "down_service",
      description: "d",
      method: "POST",
      url: "http://127.0.0.1:1/hook", // ничего не слушает
      headersJson: null,
      parametersJson: null,
      enabled: true,
    },
    {},
  )
  const out = (await tool.execute?.(
    {},
    {
      toolCallId: "t2",
      abortSignal: new AbortController().signal,
      messages: [] as never,
      context: {},
    },
  )) as { error?: string }
  expect(typeof out.error).toBe("string")
})

test("agent webhook tools are deleted with the agent (cascade)", async () => {
  const tools = await listAgentTools(wsId, agentId)
  expect(tools.length).toBeGreaterThan(0)
  await db
    .delete(schema.agents)
    .where(and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, wsId)))
  expect((await listAgentTools(wsId, agentId)).length).toBe(0)
})
