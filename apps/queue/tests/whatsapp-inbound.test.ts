import { beforeEach, expect, mock, spyOn, test } from "bun:test"
import * as aiActual from "@replyra/ai"
import * as schema from "@replyra/db/schema"
import * as queuesActual from "@replyra/queues"
import { whatsappOutboundPayload } from "@replyra/queues"
import type { Job } from "bullmq"

// Последовательные select: 1-й — агент, 2-й — готовый источник знаний.
const selectResults: unknown[][] = []
let selectCall = 0
const usageInserts: Record<string, unknown>[] = []
mock.module("@replyra/db", () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => selectResults[selectCall++] ?? [] }) }),
    }),
    insert: () => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async () => {
          usageInserts.push(v)
        },
      }),
    }),
  },
  schema,
}))

mock.module("../src/services/workspace-ban", () => ({ isOwnerBanned: async () => false }))
mock.module("../src/services/quota", () => ({
  isWithinQuota: async () => true,
  getWorkspaceModel: async () => "google/gemini-3-flash",
}))

const saveCalls: unknown[][] = []
mock.module("../src/services/whatsapp-conversation", () => ({
  loadWhatsappConversation: async () => ({ id: "conv1", status: "active" }),
  loadHistory: async () => [],
  saveWhatsappMessage: async (...args: unknown[]) => {
    saveCalls.push(args)
    return { inserted: true, text: args[2] }
  },
}))
mock.module("../src/services/crm-sync", () => ({ syncLeadIfNew: async () => undefined }))
mock.module("../src/services/workflows", () => ({ getEnabledWorkflow: async () => null }))

const replyCalls: unknown[] = []
mock.module("@replyra/ai", () => ({
  ...aiActual,
  buildKnowledgeContext: async () => "KNOWLEDGE",
  generateAgentReply: async (cfg: unknown) => {
    replyCalls.push(cfg)
    return { text: "javob", usage: { inputTokens: 100, outputTokens: 50 }, orderId: replyOrderId }
  },
}))

// Карточка заказа владельцу: сама отправка проверяется в сервисе, здесь — зовут ли её.
let replyOrderId: string | null = null
const orderAlertCalls: Array<Record<string, unknown>> = []
const alertsActual = await import("../src/services/owner-alerts")
mock.module("../src/services/owner-alerts", () => ({
  ...alertsActual,
  alertOwnerAboutOrder: async (args: Record<string, unknown>) => {
    orderAlertCalls.push(args)
    return true
  },
}))

const addCalls: Array<{ name: string; data: unknown; opts: unknown }> = []
mock.module("@replyra/queues", () => ({
  ...queuesActual,
  getQueue: () => ({
    add: async (name: string, data: unknown, opts?: unknown) => {
      addCalls.push({ name, data, opts })
      return { id: "queued" }
    },
  }),
}))

const { processWhatsappInbound } = await import("../src/workers/whatsapp-inbound.worker")

const job = (id: string, status = "active") => {
  selectResults[0] = [
    { id: "a1", name: "Agent", systemPrompt: null, language: "ru", temperature: 70, status },
  ]
  return {
    id,
    data: {
      accountId: "acc1",
      workspaceId: "w1",
      agentId: "a1",
      fromPhone: "998901234567",
      text: "Здравствуйте, есть доставка?",
    },
  } as unknown as Job
}

beforeEach(() => {
  selectCall = 0
  selectResults.length = 0
  selectResults.push([], [{ id: "kb1" }])
  saveCalls.length = 0
  usageInserts.length = 0
  replyCalls.length = 0
  addCalls.length = 0
})

test("active agent: saved, answered, billed once", async () => {
  await processWhatsappInbound(job("w1"))
  expect(saveCalls[0]).toEqual([
    "conv1",
    "user",
    "Здравствуйте, есть доставка?",
    { dedupeKey: "wa-in:w1:user" },
  ])
  expect(replyCalls).toHaveLength(1)
  expect(usageInserts).toHaveLength(1)
  expect(whatsappOutboundPayload.safeParse(addCalls[0]?.data).success).toBe(true)
})

test("paused agent: the message lands in the transcript, but no model, no reply, no quota", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {})
  await processWhatsappInbound(job("w2", "paused"))
  warn.mockRestore()
  expect(saveCalls).toEqual([
    ["conv1", "user", "Здравствуйте, есть доставка?", { dedupeKey: "wa-in:w2:user" }],
  ])
  expect(replyCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
})

test("агент сохранил заказ: владельцу уходит карточка заказа", async () => {
  replyOrderId = "order-9"
  orderAlertCalls.length = 0
  try {
    await processWhatsappInbound(job("w-order"))
    expect(orderAlertCalls).toHaveLength(1)
    expect(orderAlertCalls[0]).toMatchObject({
      workspaceId: "w1",
      orderId: "order-9",
      conversationId: "conv1",
    })
  } finally {
    replyOrderId = null
  }
})
