import { expect, test } from "bun:test"
import {
  QUEUE,
  ingestionPayload,
  maintenancePayload,
  telegramInboundPayload,
  telegramOutboundPayload,
  workflowExecutePayload,
} from "../src"

test("QUEUE has stable string names", () => {
  expect(QUEUE.ingestion).toBe("ingestion")
  expect(QUEUE.telegramOutbound).toBe("telegram-outbound")
  expect(QUEUE.maintenance).toBe("maintenance")
})

test("ingestionPayload rejects missing workspaceId", () => {
  expect(ingestionPayload.safeParse({ sourceId: "s1" }).success).toBe(false)
  expect(ingestionPayload.safeParse({ sourceId: "s1", workspaceId: "w1" }).success).toBe(true)
})

test("maintenancePayload requires task + at", () => {
  expect(maintenancePayload.safeParse({ task: "ping", at: 1 }).success).toBe(true)
  expect(maintenancePayload.safeParse({ task: "ping" }).success).toBe(false)
})

test("telegramInboundPayload requires botId + chatId + text", () => {
  const ok = { botId: "b", workspaceId: "w", agentId: "a", chatId: "42", text: "hi" }
  expect(telegramInboundPayload.safeParse(ok).success).toBe(true)
  expect(telegramInboundPayload.safeParse({ ...ok, text: undefined }).success).toBe(false)
  expect(telegramInboundPayload.safeParse({ ...ok, contactName: "Ali" }).success).toBe(true)
})

test("workflowExecutePayload: target union + continuation defaults", () => {
  const base = {
    workflowId: "wf1",
    workspaceId: "w",
    agentId: "a",
    conversationId: "c",
    text: "salom",
  }
  const tg = { ...base, target: { channel: "telegram", botId: "b", chatId: "42" } }
  const parsed = workflowExecutePayload.safeParse(tg)
  expect(parsed.success).toBe(true)
  // continuation state defaults for trigger jobs enqueued by inbound workers
  if (parsed.success) {
    expect(parsed.data.vars).toEqual({})
    expect(parsed.data.stepBase).toBe(0)
  }

  const ig = { ...base, target: { channel: "instagram", accountId: "acc", recipientId: "r" } }
  expect(workflowExecutePayload.safeParse(ig).success).toBe(true)
  const wa = { ...base, target: { channel: "whatsapp", accountId: "acc", toPhone: "+998" } }
  expect(workflowExecutePayload.safeParse(wa).success).toBe(true)

  // wrong ids for the channel are rejected (discriminated union)
  const bad = { ...base, target: { channel: "telegram", accountId: "acc", recipientId: "r" } }
  expect(workflowExecutePayload.safeParse(bad).success).toBe(false)

  // resume job round-trips its state
  const resume = {
    ...tg,
    runId: "wfrun:1",
    resumeNodeId: "m",
    vars: { aiText: "javob" },
    stepBase: 2,
  }
  const r = workflowExecutePayload.safeParse(resume)
  expect(r.success).toBe(true)
  if (r.success) expect(r.data.stepBase).toBe(2)
})

test("QUEUE.workflow is registered", () => {
  expect(QUEUE.workflow).toBe("workflow")
})

test("telegram payload demands exactly one carrier (bot XOR personal account)", () => {
  const base = { workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" }
  // A bot job and an account job are both legitimate…
  expect(telegramInboundPayload.safeParse({ ...base, botId: "b1" }).success).toBe(true)
  expect(telegramInboundPayload.safeParse({ ...base, accountId: "acc1" }).success).toBe(true)
  // …but a job naming both is ambiguous at the send step, and one naming
  // neither is undeliverable. Both must fail at enqueue, not at delivery.
  expect(
    telegramInboundPayload.safeParse({ ...base, botId: "b1", accountId: "acc1" }).success,
  ).toBe(false)
  expect(telegramInboundPayload.safeParse(base).success).toBe(false)
})

test("telegram outbound carries the carrier through", () => {
  const base = { chatId: "555", conversationId: "c1", text: "javob" }
  expect(telegramOutboundPayload.safeParse({ ...base, accountId: "acc1" }).success).toBe(true)
  expect(telegramOutboundPayload.safeParse(base).success).toBe(false)
})
