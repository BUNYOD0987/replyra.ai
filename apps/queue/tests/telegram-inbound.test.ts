import { expect, mock, test } from "bun:test"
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
mock.module("../src/services/telegram-conversation", () => ({
  loadTelegramConversation: async () => ({ id: "conv1" }),
  loadHistory: async () => [{ role: "user", content: "salom" }],
  saveTelegramMessage: async (...args: unknown[]) => {
    saveCalls.push(args)
    return { inserted: true }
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
