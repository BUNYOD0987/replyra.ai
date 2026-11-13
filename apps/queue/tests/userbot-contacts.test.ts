import { afterAll, beforeEach, expect, mock, test } from "bun:test"
import * as queuesActual from "@replyra/queues"

/**
 * Личный аккаунт владельца: кому агент не отвечает вовсе.
 *
 * В личный номер пишут мама, друзья и коллеги. Их сообщения не должны даже
 * попадать в систему: ни в очередь, ни в «Диалоги» кабинета, ни к модели.
 * Telegram сам знает, кто у владельца в контактах, — этого признака хватает.
 */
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

const { connection } = await import("../src/redis")
const { __testing } = await import("../src/services/telegram-userbot")

const ACCOUNT = "acc-contacts-test"
const session = (over: Record<string, unknown> = {}) =>
  ({
    client: {},
    workspaceId: "w1",
    agentId: "a1",
    replyToContacts: false,
    ...over,
  }) as unknown as Parameters<typeof __testing.handleIncoming>[1]

const incoming = (sender: Record<string, unknown>, id = 1) => ({
  isPrivate: true,
  message: {
    id,
    date: 1_800_000_000,
    message: "salom",
    senderId: { toString: () => "777001" },
    getSender: async () => sender,
  },
})

async function wipe() {
  const keys = await connection.keys(`tg:*:${ACCOUNT}*`)
  if (keys.length > 0) await connection.del(...keys)
}

beforeEach(async () => {
  addCalls.length = 0
  await wipe()
})
afterAll(async () => {
  await wipe()
  await connection.quit()
})

test("сообщение от человека из контактов в очередь не попадает", async () => {
  await __testing.handleIncoming(ACCOUNT, session(), incoming({ contact: true, firstName: "Мама" }))
  expect(addCalls).toHaveLength(0)
})

test("незнакомый человек — это клиент: сообщение уходит в очередь", async () => {
  await __testing.handleIncoming(ACCOUNT, session(), incoming({ firstName: "Aziz" }))
  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.data).toMatchObject({ accountId: ACCOUNT, chatId: "777001", text: "salom" })
})

test("владелец разрешил отвечать контактам: сообщение уходит в очередь", async () => {
  // У магазина постоянные покупатели бывают сохранены в контактах.
  await __testing.handleIncoming(
    ACCOUNT,
    session({ replyToContacts: true }),
    incoming({ contact: true, firstName: "Постоянный клиент" }),
  )
  expect(addCalls).toHaveLength(1)
})

test("не удалось узнать отправителя — сообщение не теряем", async () => {
  // Сбой поиска отправителя не должен стоить магазину заказа: без признака
  // «контакт» считаем человека клиентом.
  const ev = incoming({})
  ev.message.getSender = async () => {
    throw new Error("lookup failed")
  }
  await __testing.handleIncoming(ACCOUNT, session(), ev)
  expect(addCalls).toHaveLength(1)
})
