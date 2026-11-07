import { db, schema } from "@replyra/db"
import { QUEUE, getQueue } from "@replyra/queues"
import { encryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import {
  API_URL,
  afterAll,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers"

/**
 * Telegram Business: клиент пишет в аккаунт магазина, бот отвечает от имени
 * владельца. Проверяем вебхук: подключение запоминается, сообщения клиента
 * идут в очередь с id подключения, а сообщения самого владельца — нет.
 */

const SECRET = "test-business-secret-xyz"
const OWNER_ID = 7001
const CUSTOMER_ID = 8002
const CONN_ID = `biz-conn-${Date.now()}`

let email: string
let cookie: string
let botId: string

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Biz Agent", language: "ru" }),
  })
  const agent = await res.json()
  const [row] = await db
    .insert(schema.telegramBots)
    .values({
      workspaceId: agent.workspaceId,
      agentId: agent.id,
      botTokenEncrypted: encryptSecret("123456:DUMMY-business-token"),
      botUsername: "biz_test_bot",
      webhookSecret: SECRET,
      status: "active",
    })
    .returning()
  botId = row.id
})

afterAll(async () => {
  await db.delete(schema.telegramBots).where(eq(schema.telegramBots.id, botId))
  await cleanupByEmail(email)
})

async function post(update: Record<string, unknown>) {
  const res = await fetch(`${API_URL}/telegram/webhook/${botId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET },
    body: JSON.stringify(update),
  })
  expect(res.status).toBe(200)
}

function connectionUpdate(updateId: number, rights: Record<string, boolean>, isEnabled = true) {
  return {
    update_id: updateId,
    business_connection: {
      id: CONN_ID,
      user: { id: OWNER_ID, is_bot: false, first_name: "Owner", username: "shop_owner" },
      user_chat_id: OWNER_ID,
      date: 0,
      rights,
      is_enabled: isEnabled,
    },
  }
}

async function businessMessage(updateId: number, fromId: number, text: string) {
  await post({
    update_id: updateId,
    business_message: {
      message_id: updateId,
      business_connection_id: CONN_ID,
      date: 0,
      chat: { id: CUSTOMER_ID, type: "private", first_name: "Client" },
      from: { id: fromId, is_bot: false, first_name: fromId === OWNER_ID ? "Owner" : "Client" },
      text,
    },
  })
  return getQueue(QUEUE.telegramInbound).getJob(`tg:${botId}:${updateId}`)
}

test("business_connection is stored with the owner and the reply right", async () => {
  await post(connectionUpdate(5_100_001, { can_reply: true }))
  const [row] = await db
    .select()
    .from(schema.telegramBusinessConnections)
    .where(eq(schema.telegramBusinessConnections.id, CONN_ID))
  expect(row?.botId).toBe(botId)
  expect(row?.ownerUserId).toBe(String(OWNER_ID))
  expect(row?.ownerUsername).toBe("shop_owner")
  expect(row?.canReply).toBe(true)
  expect(row?.isEnabled).toBe(true)
})

test("a customer's business message is queued with the connection id", async () => {
  const job = await businessMessage(5_100_002, CUSTOMER_ID, "Narxi qancha?")
  expect(job?.data.businessConnectionId).toBe(CONN_ID)
  expect(job?.data.botId).toBe(botId)
  expect(job?.data.chatId).toBe(String(CUSTOMER_ID))
  expect(job?.data.text).toBe("Narxi qancha?")
  expect(job?.data.holdActive).toBeUndefined()
})

test("the owner typing in a chat queues nothing and quiets the bot there", async () => {
  const ownerJob = await businessMessage(5_100_003, OWNER_ID, "Сейчас отвечу сам")
  expect(ownerJob).toBeFalsy()
  // Следующий вопрос клиента сохраняется, но без автоответа.
  const job = await businessMessage(5_100_004, CUSTOMER_ID, "А доставка?")
  expect(job?.data.holdActive).toBe(true)
})

test("without the reply right the message is kept but not answered", async () => {
  await post(connectionUpdate(5_100_005, {}))
  const job = await businessMessage(5_100_006, CUSTOMER_ID + 1, "Salom")
  expect(job?.data.holdActive).toBe(true)
})

test("a disabled connection queues nothing", async () => {
  await post(connectionUpdate(5_100_007, { can_reply: true }, false))
  const job = await businessMessage(5_100_008, CUSTOMER_ID + 2, "Salom")
  expect(job).toBeFalsy()
})

test("GET /telegram/bots shows the business account behind the bot", async () => {
  const res = await fetch(`${API_URL}/telegram/bots`, { headers: { cookie } })
  const bots = (await res.json()) as {
    id: string
    business: { ownerUsername: string | null; isEnabled: boolean }[]
  }[]
  const bot = bots.find((b) => b.id === botId)
  expect(bot?.business).toEqual([
    expect.objectContaining({ ownerUsername: "shop_owner", isEnabled: false }),
  ])
})

test("a business_message for another bot's connection is ignored", async () => {
  await post(connectionUpdate(5_100_009, { can_reply: true }))
  const res = await fetch(`${API_URL}/telegram/webhook/${botId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET },
    body: JSON.stringify({
      update_id: 5_100_010,
      business_message: {
        message_id: 1,
        business_connection_id: "someone-elses-connection",
        date: 0,
        chat: { id: CUSTOMER_ID, type: "private", first_name: "Client" },
        from: { id: CUSTOMER_ID, is_bot: false, first_name: "Client" },
        text: "hi",
      },
    }),
  })
  expect(res.status).toBe(200)
  expect(await getQueue(QUEUE.telegramInbound).getJob(`tg:${botId}:5100010`)).toBeFalsy()
})
