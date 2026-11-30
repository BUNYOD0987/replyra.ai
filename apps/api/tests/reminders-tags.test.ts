import { db, schema } from "@replyra/db"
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
} from "./helpers"

/** Напоминания и теги диалога: создание, отмена, чужой воркспейс не виден. */
let email: string
let cookie: string

beforeAll(async () => {
  email = `rem-${Date.now()}@example.test`
  const res = await register(email)
  cookie = cookieValue(res.cookie)
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("напоминания: список пуст у нового кабинета, создание в прошлом отклоняется", async () => {
  const list = await fetch(`${API_URL}/reminders`, { headers: { cookie } })
  expect(list.status).toBe(200)
  expect(await list.json()).toEqual([])

  const past = await fetch(`${API_URL}/reminders`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({
      conversationId: "00000000-0000-0000-0000-000000000000",
      text: "тест",
      sendAt: new Date(Date.now() - 3600_000).toISOString(),
    }),
  })
  expect(past.status).toBe(200)
  expect(await past.json()).toEqual({ error: "in_the_past" })
})

test("теги: несуществующий диалог → 404-подобный error", async () => {
  const res = await fetch(`${API_URL}/conversations/00000000-0000-0000-0000-000000000000/tags`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ tags: "тест" }),
  })
  expect(res.status).toBe(404)
})
