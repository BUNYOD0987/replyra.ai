import { afterAll, beforeEach, expect, test } from "bun:test"
import { telegramHoldKey } from "@replyra/queues"

const { connection } = await import("../src/redis")
const { isChatHeld } = await import("../src/services/telegram-hold")

const account = { accountId: "hold-test-acc", chatId: "555" }
const business = { botId: "hold-test-bot", businessConnectionId: "hold-test-conn", chatId: "555" }

async function wipe() {
  const keys = await connection.keys("tg:hold:*hold-test-*")
  if (keys.length > 0) await connection.del(...keys)
}
beforeEach(wipe)
afterAll(async () => {
  await wipe()
  await connection.quit()
})

test("отметки нет — владелец чат не ведёт", async () => {
  expect(await isChatHeld(account)).toBe(false)
  expect(await isChatHeld(business)).toBe(false)
})

test("отметка стоит — ведёт, и именно в этом чате", async () => {
  await connection.set(telegramHoldKey(account) as string, "1", "EX", 60)
  expect(await isChatHeld(account)).toBe(true)
  expect(await isChatHeld({ ...account, chatId: "777" })).toBe(false)

  await connection.set(telegramHoldKey(business) as string, "1", "EX", 60)
  expect(await isChatHeld(business)).toBe(true)
})

test("у обычного бота перехвата по набору текста нет", async () => {
  expect(await isChatHeld({ botId: "hold-test-bot", chatId: "555" })).toBe(false)
})
