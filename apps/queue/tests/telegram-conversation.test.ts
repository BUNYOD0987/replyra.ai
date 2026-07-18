import { beforeEach, expect, mock, test } from "bun:test"
import * as schema from "@replyra/db/schema"

// Mutable state driving the fake drizzle transaction.
let insertReturns: Array<{ id: string }> = [{ id: "m1" }]
let selectReturns: Array<{ partsJson: string }> = []
const calls = {
  txUsed: false,
  insertValues: [] as Record<string, unknown>[],
  conflictTargets: [] as unknown[],
  updates: 0,
  selects: 0,
}

const tx = {
  insert: (_table: unknown) => ({
    values: (v: Record<string, unknown>) => {
      calls.insertValues.push(v)
      return {
        onConflictDoNothing: (cfg: unknown) => {
          calls.conflictTargets.push(cfg)
          return { returning: async (_sel: unknown) => insertReturns }
        },
      }
    },
  }),
  // The duplicate path reads the stored row back so delivery can use the
  // canonical persisted text rather than the caller's (possibly regenerated) one.
  select: (_sel: unknown) => ({
    from: (_table: unknown) => ({
      where: (_w: unknown) => ({
        limit: async (_n: number) => {
          calls.selects += 1
          return selectReturns
        },
      }),
    }),
  }),
  update: (_table: unknown) => ({
    set: (_v: unknown) => ({
      where: async (_w: unknown) => {
        calls.updates += 1
        return []
      },
    }),
  }),
}

mock.module("@replyra/db", () => ({
  db: {
    transaction: async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => {
      calls.txUsed = true
      return fn(tx)
    },
  },
  schema,
}))

const { saveTelegramMessage } = await import("../src/services/telegram-conversation")

beforeEach(() => {
  insertReturns = [{ id: "m1" }]
  selectReturns = []
  calls.txUsed = false
  calls.insertValues.length = 0
  calls.conflictTargets.length = 0
  calls.updates = 0
  calls.selects = 0
})

test("wraps message insert + lastMessageAt update in one transaction", async () => {
  const res = await saveTelegramMessage("c1", "user", "salom", {
    dedupeKey: "tg-in:1:user",
  })
  expect(calls.txUsed).toBe(true)
  expect(calls.insertValues[0]?.dedupeKey).toBe("tg-in:1:user")
  expect(calls.insertValues[0]?.partsJson).toBe(JSON.stringify([{ type: "text", text: "salom" }]))
  expect(calls.updates).toBe(1)
  expect(res).toEqual({ inserted: true, text: "salom" })
})

test("duplicate dedupeKey: no bump, returns the STORED text, not the caller's", async () => {
  insertReturns = [] // ON CONFLICT DO NOTHING returned no row
  // The transcript already holds the first run's reply; a retry regenerates a
  // different text — delivery must use what was persisted.
  selectReturns = [{ partsJson: JSON.stringify([{ type: "text", text: "первый ответ" }]) }]
  const res = await saveTelegramMessage("c1", "assistant", "перегенерированный ответ", {
    dedupeKey: "tg-in:1:assistant",
  })
  expect(calls.updates).toBe(0)
  expect(calls.selects).toBe(1)
  expect(res).toEqual({ inserted: false, text: "первый ответ" })
})

test("duplicate without a readable stored row falls back to the caller's text", async () => {
  insertReturns = []
  selectReturns = [] // dedupe row vanished (e.g. purged) — nothing to read back
  const res = await saveTelegramMessage("c1", "assistant", "javob", {
    dedupeKey: "tg-in:1:assistant",
  })
  expect(res).toEqual({ inserted: false, text: "javob" })
})

test("tokens default to 0 and dedupeKey is optional", async () => {
  const res = await saveTelegramMessage("c1", "assistant", "javob")
  expect(calls.insertValues[0]?.tokensIn).toBe(0)
  expect(calls.insertValues[0]?.tokensOut).toBe(0)
  expect(calls.insertValues[0]?.dedupeKey).toBeUndefined()
  expect(calls.updates).toBe(1)
  expect(res).toEqual({ inserted: true, text: "javob" })
})
