import { beforeEach, expect, mock, test } from "bun:test"
import * as schema from "@replyra/db/schema"
import * as queuesActual from "@replyra/queues"
import type { Job } from "bullmq"

// Sequential results: 1st select = agents lookup, 2nd = ready knowledge source.
const selectResults: unknown[][] = [
  [{ id: "a1", name: "Agent", systemPrompt: null, model: null, temperature: 70 }],
  [{ id: "kb1" }],
]
let selectCall = 0
const usageInserts: Record<string, unknown>[] = []
const usageConflicts: unknown[] = []

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        where: (_w: unknown) => ({
          limit: async (_n: number) => selectResults[selectCall++] ?? [],
        }),
      }),
    }),
    insert: (_t: unknown) => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async (cfg: unknown) => {
          usageInserts.push(v)
          usageConflicts.push(cfg)
        },
      }),
    }),
  },
  schema,
}))

const saveCalls: unknown[][] = []
// When set, simulates a stall-retry: the assistant row already exists, so the
// save is a no-op that returns the FIRST run's persisted text.
let storedAssistantText: string | null = null
mock.module("../src/services/telegram-conversation", () => ({
  loadTelegramConversation: async () => ({ id: "conv1" }),
  loadHistory: async () => [{ role: "user", content: "salom" }],
  saveTelegramMessage: async (...args: unknown[]) => {
    saveCalls.push(args)
    if (storedAssistantText !== null && args[1] === "assistant") {
      return { inserted: false, text: storedAssistantText }
    }
    return { inserted: true, text: args[2] }
  },
}))

mock.module("../src/services/crm-sync", () => ({
  syncLeadIfNew: async () => undefined,
}))

mock.module("@replyra/ai", () => ({
  generateAgentReply: async () => ({
    text: "javob",
    usage: { inputTokens: 100, outputTokens: 50 },
  }),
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

const { processTelegramInbound } = await import("../src/workers/telegram-inbound.worker")

beforeEach(() => {
  selectCall = 0
  selectResults[0] = [{ id: "a1", name: "Agent", systemPrompt: null, model: null, temperature: 70 }]
  selectResults[1] = [{ id: "kb1" }]
  storedAssistantText = null
  saveCalls.length = 0
  addCalls.length = 0
  usageInserts.length = 0
  usageConflicts.length = 0
})

test("inbound writes and outbound enqueue are idempotent per job.id", async () => {
  const job = {
    id: "job-42",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job

  const res = await processTelegramInbound(job)
  expect(res).toEqual({ ok: true })

  // user + assistant messages carry job-scoped dedupe keys
  expect(saveCalls[0]).toEqual(["conv1", "user", "salom", { dedupeKey: "tg-in:job-42:user" }])
  expect(saveCalls[1]?.[0]).toBe("conv1")
  expect(saveCalls[1]?.[1]).toBe("assistant")
  expect(saveCalls[1]?.[2]).toBe("javob")
  expect(saveCalls[1]?.[3]).toEqual({
    tokensIn: 100,
    tokensOut: 50,
    dedupeKey: "tg-in:job-42:assistant",
  })

  // usage event is inserted with ON CONFLICT DO NOTHING on its dedupe key.
  // qty = 1 (meters by message, not tokens) matching the plan copy "xabar/oy".
  expect(usageInserts[0]?.dedupeKey).toBe("tg-in:job-42")
  expect(usageInserts[0]?.qty).toBe(1)
  expect(usageConflicts[0]).toEqual({ target: schema.usageEvents.dedupeKey })

  // outbound enqueue uses a deterministic jobId so BullMQ drops retried adds
  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.name).toBe("outbound")
  expect(addCalls[0]?.data).toEqual({
    botId: "b1",
    chatId: "555",
    conversationId: "conv1",
    text: "javob",
  })
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-job-42" })
})

test("non-text message: answers with a fallback instead of silence", async () => {
  // Telegram delivers photo/voice/etc. under the `message` update we subscribe
  // to. These used to match no handler at all: the webhook 200'd and the
  // customer got nothing back.
  const job = {
    id: "job-77",
    data: {
      botId: "b1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "",
      kind: "unsupported",
      mediaKind: "photo",
    },
  } as unknown as Job

  const res = await processTelegramInbound(job)
  expect(res).toEqual({ ok: true })

  // The attachment is recorded in the transcript so the conversation reads correctly.
  expect(saveCalls[0]).toEqual(["conv1", "user", "[photo]", { dedupeKey: "tg-in:job-77:user" }])
  expect(saveCalls[1]?.[1]).toBe("assistant")
  expect(saveCalls[1]?.[2]).toContain("matnli")

  // No AI call means no quota burn for a message the agent never read.
  expect(usageInserts).toHaveLength(0)

  // The customer still gets a reply, on the same deterministic outbound jobId.
  expect(addCalls).toHaveLength(1)
  expect((addCalls[0]?.data as { text: string }).text).toContain("matnli")
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-job-77" })
})

test("defaults to the text path when kind is absent (jobs enqueued pre-upgrade)", async () => {
  const job = {
    id: "job-88",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job

  await processTelegramInbound(job)
  expect(saveCalls[0]?.[2]).toBe("salom")
  expect((addCalls[0]?.data as { text: string }).text).toBe("javob")
})

test("stall-retry delivers the PERSISTED reply, not the regenerated one", async () => {
  // Run 1 saved "birinchi javob" and crashed before the outbound enqueue.
  // Run 2 regenerates a different text (temperature > 0) — the customer must
  // still receive exactly what the transcript recorded.
  storedAssistantText = "birinchi javob"
  const job = {
    id: "job-42",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job

  await processTelegramInbound(job)
  expect((addCalls[0]?.data as { text: string }).text).toBe("birinchi javob")
})
