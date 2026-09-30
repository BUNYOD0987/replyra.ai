import { expect, test } from "bun:test"
import { workspaceBotStatus } from "../src/lib/bot-status"

test("бот отвечает: активный агент + канал + свежие диалоги", () => {
  expect(
    workspaceBotStatus({ activeAgents: 1, hasMessagingChannel: true, recentConversations: 3 }),
  ).toEqual({ ok: true, reason: null })
})

test("нет активного агента → no_agent (даже если канал и трафик есть)", () => {
  expect(
    workspaceBotStatus({ activeAgents: 0, hasMessagingChannel: true, recentConversations: 3 }),
  ).toEqual({ ok: false, reason: "no_agent" })
})

test("агент есть, но нет канала → no_channel", () => {
  expect(
    workspaceBotStatus({ activeAgents: 2, hasMessagingChannel: false, recentConversations: 0 }),
  ).toEqual({ ok: false, reason: "no_channel" })
})

test("владелец заблокирован → owner_banned, даже когда всё остальное в порядке", () => {
  expect(
    workspaceBotStatus({
      ownerBanned: true,
      activeAgents: 1,
      hasMessagingChannel: true,
      recentConversations: 3,
    }),
  ).toEqual({ ok: false, reason: "owner_banned" })
})

test("агент + канал, но нет свежих диалогов → no_activity", () => {
  expect(
    workspaceBotStatus({ activeAgents: 1, hasMessagingChannel: true, recentConversations: 0 }),
  ).toEqual({ ok: false, reason: "no_activity" })
})
