import { beforeEach, expect, mock, test } from "bun:test"
import * as schema from "@replyra/db/schema"
import type { Job, Worker } from "bullmq"
import { TELEGRAM_TEXT_LIMIT } from "../../../packages/shared/src/chunk"
import * as shared from "../../../packages/shared/src/index"

let sendStateRows: unknown[] = []
let botRows: unknown[] = [{ id: "b1", botTokenEncrypted: "enc" }]
const sent: Array<{ chatId: string; text: string }> = []
const sendInserts: Record<string, unknown>[] = []

mock.module("@replyra/db", () => ({
  db: {
    // Dispatch on the table object so call order doesn't matter.
    select: (_sel?: unknown) => ({
      from: (table: unknown) => ({
        // The ledger lookup awaits where() directly (it fetches every chunk key
        // at once); the bot lookup ends in limit(). Support both shapes.
        where: (_w: unknown) => {
          const rows = table === schema.telegramOutboundSends ? sendStateRows : botRows
          // Awaitable on its own, and still chainable via .limit().
          const q = Promise.resolve(rows) as Promise<unknown[]> & {
            limit: (n: number) => Promise<unknown[]>
          }
          q.limit = async (_n: number) => rows
          return q
        },
      }),
    }),
    insert: (_t: unknown) => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async () => {
          sendInserts.push(v)
        },
      }),
    }),
  },
  schema,
}))

mock.module("grammy", () => ({
  Bot: class {
    api = {
      sendMessage: async (chatId: string, text: string) => {
        sent.push({ chatId, text })
        return { message_id: 1 }
      },
    }
    // biome-ignore lint/complexity/noUselessConstructor: matches grammy's Bot(token) shape
    constructor(_token: string) {}
  },
  GrammyError: class extends Error {},
}))

// mock.module replaces the WHOLE module AND is global across the test run, so
// listing only the stubs here would strip every other export from @replyra/shared
// for other test files too (that is what used to hide getPlan from the inbound
// worker's quota check). Spread the real module and override only decryptSecret.
mock.module("@replyra/shared", () => ({
  ...shared,
  decryptSecret: (s: string) => `dec:${s}`,
}))

// The personal-account carrier delivers over a live MTProto client the queue
// process owns. Stub it so the routing decision can be tested without a session.
const sentAsAccount: Array<{ accountId: string; chatId: string; text: string }> = []
mock.module("../src/services/telegram-userbot", () => ({
  sendAsAccount: async (accountId: string, chatId: string, text: string) => {
    sentAsAccount.push({ accountId, chatId, text })
  },
}))

const { makeOutboundProcessor } = await import("../src/workers/telegram-outbound.worker")
const { ledgerKey } = await import("../src/services/send-ledger")

const jobData = { botId: "b1", chatId: "555", conversationId: "conv1", text: "javob" }
const getWorker = () => {
  throw new Error("rateLimit must not be reached in these tests")
}

beforeEach(() => {
  sendStateRows = []
  botRows = [{ id: "b1", botTokenEncrypted: "enc" }]
  sent.length = 0
  sendInserts.length = 0
  sentAsAccount.length = 0
})

test("first delivery: sends, then records send state keyed to job.id + content hash", async () => {
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  const res = await process({ id: "in-42", data: jobData } as unknown as Job)
  expect(res).toEqual({ ok: true })
  expect(sent).toEqual([{ chatId: "555", text: "javob" }])
  expect(sendInserts).toHaveLength(1)
  expect(sendInserts[0]?.jobId).toBe(ledgerKey("tg-out", "in-42", ["javob"], 0))
  expect(sendInserts[0]?.conversationId).toBe("conv1")
})

test("retry after a recorded send: returns ok without resending", async () => {
  sendStateRows = [{ jobId: ledgerKey("tg-out", "in-42", ["javob"], 0) }]
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  const res = await process({ id: "in-42", data: jobData } as unknown as Job)
  expect(res).toEqual({ ok: true })
  expect(sent).toEqual([])
  expect(sendInserts).toEqual([])
})

test("recycled job id with DIFFERENT text does not false-skip (content hash in key)", async () => {
  // Redis flush recycles auto-increment ids; the old Postgres ledger row must
  // not swallow a brand-new reply. Different text → different hash → sends.
  sendStateRows = [{ jobId: ledgerKey("tg-out", "in-42", ["eski javob"], 0) }]
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  const res = await process({ id: "in-42", data: jobData } as unknown as Job)
  expect(res).toEqual({ ok: true })
  expect(sent).toEqual([{ chatId: "555", text: "javob" }])
})

test("over-limit reply: sends ordered chunks, each with its own ledger key", async () => {
  // Used to throw GrammyError 400 and deliver nothing at all.
  const long = `${"a".repeat(TELEGRAM_TEXT_LIMIT)} ${"b".repeat(200)}`
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  const res = await process({ id: "in-44", data: { ...jobData, text: long } } as unknown as Job)

  expect(res).toEqual({ ok: true })
  expect(sent).toHaveLength(2)
  expect(sent[0]?.text).toBe("a".repeat(TELEGRAM_TEXT_LIMIT))
  expect(sent[1]?.text).toBe("b".repeat(200))
  for (const s of sent) expect(s.text.length).toBeLessThanOrEqual(TELEGRAM_TEXT_LIMIT)
  const expChunks = ["a".repeat(TELEGRAM_TEXT_LIMIT), "b".repeat(200)]
  expect(sendInserts.map((i) => i.jobId)).toEqual([
    ledgerKey("tg-out", "in-44", expChunks, 0),
    ledgerKey("tg-out", "in-44", expChunks, 1),
  ])
})

test("retry mid-way through a chunked reply resumes at the first unsent chunk", async () => {
  const long = `${"a".repeat(TELEGRAM_TEXT_LIMIT)} ${"b".repeat(200)}`
  const expChunks = ["a".repeat(TELEGRAM_TEXT_LIMIT), "b".repeat(200)]
  sendStateRows = [{ jobId: ledgerKey("tg-out", "in-44", expChunks, 0) }] // chunk 0 delivered
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  const res = await process({ id: "in-44", data: { ...jobData, text: long } } as unknown as Job)

  expect(res).toEqual({ ok: true })
  expect(sent).toEqual([{ chatId: "555", text: "b".repeat(200) }])
  expect(sendInserts.map((i) => i.jobId)).toEqual([ledgerKey("tg-out", "in-44", expChunks, 1)])
})

test("missing bot record: drops the job without sending or recording", async () => {
  botRows = []
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  const res = await process({ id: "in-43", data: jobData } as unknown as Job)
  expect(res).toEqual({ ok: true })
  expect(sent).toEqual([])
  expect(sendInserts).toEqual([])
})

test("personal account job delivers over MTProto, never through the bot API", async () => {
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  const res = await process({
    id: "in-90",
    data: { accountId: "acc1", chatId: "555", conversationId: "conv1", text: "javob" },
  } as unknown as Job)

  expect(res).toEqual({ ok: true })
  expect(sentAsAccount).toEqual([{ accountId: "acc1", chatId: "555", text: "javob" }])
  expect(sent).toEqual([]) // the bot must stay out of it entirely
})

test("account ledger keys cannot collide with bot ledger keys on the same job id", async () => {
  // Both carriers share one ledger table; a shared job id with identical text
  // would false-skip the second send if the prefix were not part of the key.
  sendStateRows = [{ jobId: ledgerKey("tg-out", "in-91", ["javob"], 0) }]
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker)
  await process({
    id: "in-91",
    data: { accountId: "acc1", chatId: "555", conversationId: "conv1", text: "javob" },
  } as unknown as Job)

  expect(sentAsAccount).toHaveLength(1)
  expect(sendInserts[0]?.jobId).toBe(ledgerKey("tg-acc-out", "in-91", ["javob"], 0))
})
