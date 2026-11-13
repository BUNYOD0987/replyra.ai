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
    // Пауза перед ответом выключена: с ней воркер откладывает сообщение
    // отдельной задачей в ту же очередь, а тест про повторную доставку ниже
    // считает задачи — и считал бы чужую.
    body: JSON.stringify({ name: "TG Agent", language: "uz", replyDelaySec: 0 }),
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

/**
 * Неизвестный бот с адресов Telegram. Промахи отсюда не блокируют IP (адреса
 * общие для всех ботов), поэтому чужой бот, направленный на выдуманный UUID,
 * иначе стоил бы запроса в базу на каждый апдейт. Первый промах запоминается
 * по botId: чтобы доказать, что второй в базу не ходит, между ними кладём в
 * базу строку с этим id — ответ всё равно 404.
 */
test("webhook: unknown botId from Telegram is remembered — the next hit skips the DB", async () => {
  const { producerConnection } = await import("@replyra/queues")
  const ghostId = crypto.randomUUID()
  const hit = () =>
    fetch(`${API_URL}/telegram/webhook/${ghostId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": SECRET,
        // Адрес из подсети Telegram — промах не считается против IP.
        "X-Forwarded-For": "149.154.167.220",
      },
      body: JSON.stringify(update),
    })
  try {
    expect((await hit()).status).toBe(404)
    expect(await producerConnection.exists(`tgbot:missing:${ghostId}`)).toBe(1)
    await db.insert(schema.telegramBots).values({
      id: ghostId,
      workspaceId,
      agentId,
      botTokenEncrypted: encryptSecret(DUMMY_TOKEN),
      botUsername: "ghost_bot",
      webhookSecret: SECRET,
      status: "active",
    })
    expect((await hit()).status).toBe(404)
  } finally {
    await db.delete(schema.telegramBots).where(eq(schema.telegramBots.id, ghostId))
    await producerConnection.del(`tgbot:missing:${ghostId}`)
  }
})

test("webhook: a miss from a non-Telegram address is not remembered (the IP counter handles it)", async () => {
  // Ключ на каждый выдуманный UUID с каждого адреса — рост Redis за чужой
  // счёт, а Redis общий с очередями. Посторонних и так режет счётчик по IP.
  const { producerConnection } = await import("@replyra/queues")
  const ghostId = crypto.randomUUID()
  const res = await fetch(`${API_URL}/telegram/webhook/${ghostId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.77" },
    body: JSON.stringify(update),
  })
  expect(res.status).toBe(404)
  expect(await producerConnection.exists(`tgbot:missing:${ghostId}`)).toBe(0)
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

/** Отправить апдейт в вебхук бота и вернуть поставленную задачу. */
async function postUpdate(updateId: number, message: Record<string, unknown>) {
  const res = await fetch(`${API_URL}/telegram/webhook/${botId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": SECRET,
    },
    body: JSON.stringify({
      update_id: updateId,
      message: {
        message_id: updateId,
        date: 0,
        chat: { id: 42, type: "private" },
        from: { id: 42, is_bot: false, first_name: "T", language_code: "ru" },
        ...message,
      },
    }),
  })
  expect(res.status).toBe(200)
  return getQueue(QUEUE.telegramInbound).getJob(`tg:${botId}:${updateId}`)
}

test("voice message enqueues a media job with the file to transcribe", async () => {
  const job = await postUpdate(987_655, {
    voice: { file_id: "v1", file_unique_id: "uv1", duration: 7, mime_type: "audio/ogg" },
  })
  expect(job?.data.kind).toBe("media")
  expect(job?.data.mediaKind).toBe("voice")
  expect(job?.data.media).toEqual({ fileId: "v1", mimeType: "audio/ogg", durationSec: 7 })
})

test("photo with caption: the largest size and the caption travel together", async () => {
  // Telegram присылает несколько размеров — описывать надо самый крупный, а
  // подпись («сколько стоит?») не должна отрываться от фото.
  const job = await postUpdate(987_656, {
    photo: [
      { file_id: "small", file_unique_id: "u1", width: 90, height: 90 },
      { file_id: "big", file_unique_id: "u2", width: 1280, height: 1280, file_size: 90_000 },
    ],
    caption: " Сколько стоит? ",
  })
  expect(job?.data.kind).toBe("media")
  expect(job?.data.mediaKind).toBe("photo")
  expect(job?.data.media?.fileId).toBe("big")
  expect(job?.data.text).toBe("Сколько стоит?")
})

test("image sent as a file is a photo; a sticker stays unsupported", async () => {
  const doc = await postUpdate(987_657, {
    document: { file_id: "d1", file_unique_id: "ud1", mime_type: "image/png", file_size: 5_000 },
  })
  expect(doc?.data.kind).toBe("media")
  expect(doc?.data.media?.mimeType).toBe("image/png")

  // Стикер не вопрос — модель не зовём, отвечаем прежней заглушкой.
  const sticker = await postUpdate(987_658, {
    sticker: { file_id: "s1", file_unique_id: "us1", width: 512, height: 512, type: "regular" },
  })
  expect(sticker?.data.kind).toBe("unsupported")
  expect(sticker?.data.mediaKind).toBe("sticker")
})

test("album parts carry the group id and order — the worker answers the album once", async () => {
  const photo = await postUpdate(987_659, {
    media_group_id: "album-1",
    photo: [{ file_id: "a1", file_unique_id: "ua1", width: 800, height: 800 }],
    caption: "Сколько стоит?",
  })
  expect(photo?.data).toMatchObject({ kind: "media", mediaGroupId: "album-1", messageId: 987_659 })

  // Видео с подписью в альбоме: отвечаем на подпись, но метка «[video]» нужна переписке.
  const video = await postUpdate(987_660, {
    media_group_id: "album-1",
    video: { file_id: "v1", file_unique_id: "uv1", width: 1, height: 1, duration: 3 },
    caption: "А это?",
  })
  expect(video?.data).toMatchObject({
    kind: "text",
    mediaKind: "video",
    mediaGroupId: "album-1",
    messageId: 987_660,
  })

  const single = await postUpdate(987_661, {
    photo: [{ file_id: "s1", file_unique_id: "us1", width: 800, height: 800 }],
  })
  expect(single?.data.mediaGroupId).toBeUndefined()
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
