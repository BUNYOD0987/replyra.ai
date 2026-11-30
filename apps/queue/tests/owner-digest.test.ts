import { expect, test } from "bun:test"
import { type WorkspaceDigest, digestText, yesterdayBounds } from "../src/services/owner-digest"

test("сутки «вчера» по Ташкенту — ровно 24 часа, заканчиваются в 00:00 локального дня", () => {
  const { from, to } = yesterdayBounds(new Date("2026-11-30T06:00:00Z"))
  // 06:00 UTC = 11:00 Ташкент → «вчера» = 28.11 19:00 UTC — 29.11 19:00 UTC
  expect(to.toISOString()).toBe("2026-11-29T19:00:00.000Z")
  expect(from.toISOString()).toBe("2026-11-28T19:00:00.000Z")
  expect(to.getTime() - from.getTime()).toBe(24 * 60 * 60 * 1000)
})

test("сводка: только непустые строки, оценки с обеими руками", () => {
  const d: WorkspaceDigest = {
    workspaceId: "ws",
    botId: "b",
    notifyChatId: "c",
    conversations: 23,
    orders: 4,
    likes: 2,
    dislikes: 1,
  }
  const text = digestText(d)
  expect(text).toContain("💬 диалогов: 23")
  expect(text).toContain("🛒 заказов: 4")
  expect(text).toContain("👍 2 / 👎 1")
})

test("сводка: без оценок — строки оценок нет вовсе", () => {
  const d: WorkspaceDigest = {
    workspaceId: "ws",
    botId: "b",
    notifyChatId: "c",
    conversations: 3,
    orders: 0,
    likes: 0,
    dislikes: 0,
  }
  const text = digestText(d)
  expect(text).toContain("💬 диалогов: 3")
  expect(text).not.toContain("🛒")
  expect(text).not.toContain("⭐")
})
