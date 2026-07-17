import { spyOn } from "bun:test"
import { db, schema } from "@replyra/db"
import { QUEUE, getQueue } from "@replyra/queues"
import { encryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { deleteBot } from "../src/services/telegram"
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

const DUMMY_TOKEN = "123456:DUMMY-telegram-token"
const SECRET = "test-webhook-secret-abc"

let email: string
let cookie: string
let botId: string
let workspaceId: string
let agentId: string

const update = {
  update_id: 1,
  message: {
    message_id: 1,
    date: 0,
    chat: { id: 42, type: "private" },
    from: { id: 42, is_bot: false, first_name: "T" },
    text: "Salom",
  },
}

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)

  // Create an agent (gives us workspaceId + agentId).
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "TG Agent", language: "uz" }),
  })
  const agent = await res.json()
  agentId = agent.id
  workspaceId = agent.workspaceId

  // Insert a telegram_bots row directly (connectBot would hit real Telegram).
  const [row] = await db
    .insert(schema.telegramBots)
    .values({
      workspaceId,
      agentId,
      botTokenEncrypted: encryptSecret(DUMMY_TOKEN),
      botUsername: "test_bot",
      webhookSecret: SECRET,
      status: "active",
    })
    .returning()
  botId = row.id
})

afterAll(async () => {
  await db.delete(schema.telegramBots).where(eq(schema.telegramBots.id, botId))
  await cleanupByEmail(email) // cascades workspace → agent → conversations
})

test("GET /telegram/bots without auth → 401", async () => {
  const res = await fetch(`${API_URL}/telegram/bots`)
  expect(res.status).toBe(401)
})

test("webhook with wrong secret token → 401", async () => {
  const res = await fetch(`${API_URL}/telegram/webhook/${botId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": "WRONG",
    },
    body: JSON.stringify(update),
  })
  expect(res.status).toBe(401)
})

test("webhook with valid secret → 200 and enqueues inbound job", async () => {
  const q = getQueue(QUEUE.telegramInbound)
  const before = await q.getJobCounts("wait", "active", "completed", "delayed")
  const beforeTotal =
    (before.wait ?? 0) + (before.active ?? 0) + (before.completed ?? 0) + (before.delayed ?? 0)

  const res = await fetch(`${API_URL}/telegram/webhook/${botId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": SECRET,
    },
    body: JSON.stringify(update),
  })
  expect(res.status).toBe(200)

  const after = await q.getJobCounts("wait", "active", "completed", "delayed")
  const afterTotal =
    (after.wait ?? 0) + (after.active ?? 0) + (after.completed ?? 0) + (after.delayed ?? 0)
  expect(afterTotal).toBe(beforeTotal + 1)
})

/** Total jobs across every state we care about. */
async function jobTotal() {
  const c = await getQueue(QUEUE.telegramInbound).getJobCounts(
    "wait",
    "active",
    "completed",
    "delayed",
  )
  return (c.wait ?? 0) + (c.active ?? 0) + (c.completed ?? 0) + (c.delayed ?? 0)
}

test("re-delivered update_id does not enqueue a second job", async () => {
  // Telegram re-delivers an update on any non-200 or timeout. Without a
  // deterministic jobId that produced a second AI reply and a second billed
  // message for one customer message.
  const dupe = {
    ...update,
    update_id: 987_654,
    message: { ...update.message, message_id: 4242 },
  }
  const post = () =>
    fetch(`${API_URL}/telegram/webhook/${botId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": SECRET,
      },
      body: JSON.stringify(dupe),
    })

  const before = await jobTotal()
  expect((await post()).status).toBe(200)
  const afterFirst = await jobTotal()
  expect(afterFirst).toBe(before + 1)

  // Same update delivered again — must be a no-op, and must still 200 so
  // Telegram stops retrying.
  expect((await post()).status).toBe(200)
  expect(await jobTotal()).toBe(afterFirst)
})

test("non-text message enqueues an unsupported-kind job rather than vanishing", async () => {
  // allowed_updates is ["message"], so Telegram delivers photos. They used to
  // match no handler: 200 returned, nothing queued, customer got silence.
  const photo = {
    update_id: 987_655,
    message: {
      message_id: 4243,
      date: 0,
      chat: { id: 42, type: "private" },
      from: { id: 42, is_bot: false, first_name: "T" },
      photo: [{ file_id: "f1", file_unique_id: "u1", width: 90, height: 90 }],
    },
  }
  const before = await jobTotal()
  const res = await fetch(`${API_URL}/telegram/webhook/${botId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": SECRET,
    },
    body: JSON.stringify(photo),
  })
  expect(res.status).toBe(200)
  expect(await jobTotal()).toBe(before + 1)

  const job = await getQueue(QUEUE.telegramInbound).getJob(`tg:${botId}:987655`)
  expect(job?.data.kind).toBe("unsupported")
  expect(job?.data.mediaKind).toBe("photo")
})

test("deleteBot logs deleteWebhook failure and still deletes the row", async () => {
  const [row] = await db
    .insert(schema.telegramBots)
    .values({
      workspaceId,
      agentId,
      botTokenEncrypted: encryptSecret(DUMMY_TOKEN),
      botUsername: "test_bot_delete",
      webhookSecret: "delete-test-secret",
      status: "active",
    })
    .returning()

  let loggedFailure = false
  const errorSpy = spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("[telegram] deleteWebhook failed")) {
      loggedFailure = true
    }
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => {
    throw new Error("simulated network failure")
  }) as unknown as typeof fetch

  try {
    // Must resolve (best-effort webhook removal), not reject.
    await deleteBot(workspaceId, row.id)
  } finally {
    globalThis.fetch = originalFetch
    errorSpy.mockRestore()
  }

  const remaining = await db
    .select()
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.id, row.id))
  expect(remaining.length).toBe(0) // row deleted despite Telegram failure
  expect(loggedFailure).toBe(true) // ...but the failure was recorded
})
