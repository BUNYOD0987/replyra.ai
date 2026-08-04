import { expect, mock, test } from "bun:test"
import * as schema from "@replyra/db/schema"

// Одна строка в ответе = владелец забанен, пустой массив = не забанен.
let joinRows: unknown[] = []

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        innerJoin: (_t2: unknown, _on: unknown) => ({
          where: (_w: unknown) => ({
            limit: async (_n: number) => joinRows,
          }),
        }),
      }),
    }),
  },
  schema,
}))

test("владелец не забанен — воркспейс отвечает", async () => {
  joinRows = []
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned("ws1")).toBe(false)
})

test("владелец забанен — воркспейс молчит", async () => {
  joinRows = [{ id: "ws1" }]
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned("ws1")).toBe(true)
})
