import { db, schema } from "@replyra/db"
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
 * Личный аккаунт Telegram: переключатель «отвечать контактам».
 *
 * По умолчанию агент не отвечает тем, кто у владельца в контактах: в личный
 * номер пишут родные и друзья. Владелец может включить ответы — у магазина
 * постоянные покупатели бывают сохранены в записной книжке.
 */

let ownerEmail: string
let ownerCookie: string
let strangerEmail: string
let strangerCookie: string
let accountId: string

beforeAll(async () => {
  ownerEmail = testEmail()
  ownerCookie = cookieValue((await register(ownerEmail)).cookie)
  strangerEmail = testEmail()
  strangerCookie = cookieValue((await register(strangerEmail)).cookie)

  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: ownerCookie },
    body: JSON.stringify({ name: "Contacts Agent", language: "ru" }),
  })
  const agent = await res.json()
  const [row] = await db
    .insert(schema.telegramAccounts)
    .values({
      workspaceId: agent.workspaceId,
      agentId: agent.id,
      phone: `+99890${Date.now() % 10_000_000}`,
      sessionEncrypted: encryptSecret("dummy-session"),
      // Не active: воркер подключает только активные аккаунты, а с выдуманной
      // сессией он пошёл бы стучаться в Telegram.
      status: "revoked",
    })
    .returning()
  accountId = row.id
})

afterAll(async () => {
  await db.delete(schema.telegramAccounts).where(eq(schema.telegramAccounts.id, accountId))
  await cleanupByEmail(ownerEmail)
  await cleanupByEmail(strangerEmail)
})

async function listed(cookie: string) {
  const res = await fetch(`${API_URL}/telegram/accounts`, { headers: { cookie } })
  const body = (await res.json()) as { accounts: Array<{ id: string; replyToContacts?: boolean }> }
  return body.accounts.find((a) => a.id === accountId)
}

function patch(cookie: string, body: unknown) {
  return fetch(`${API_URL}/telegram/accounts/${accountId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  })
}

async function stored(): Promise<boolean | undefined> {
  const [row] = await db
    .select({ replyToContacts: schema.telegramAccounts.replyToContacts })
    .from(schema.telegramAccounts)
    .where(eq(schema.telegramAccounts.id, accountId))
  return row?.replyToContacts
}

test("по умолчанию контактам не отвечаем, и кабинет это видит", async () => {
  expect((await listed(ownerCookie))?.replyToContacts).toBe(false)
})

test("владелец включает и выключает ответы контактам", async () => {
  const on = await patch(ownerCookie, { replyToContacts: true })
  expect(on.status).toBe(200)
  expect(await stored()).toBe(true)
  expect((await listed(ownerCookie))?.replyToContacts).toBe(true)

  const off = await patch(ownerCookie, { replyToContacts: false })
  expect(off.status).toBe(200)
  expect(await stored()).toBe(false)
})

test("чужой аккаунт изменить нельзя", async () => {
  const res = await patch(strangerCookie, { replyToContacts: true })
  expect(res.status).toBe(404)
  expect(await stored()).toBe(false)
})

test("без входа переключатель недоступен", async () => {
  const res = await fetch(`${API_URL}/telegram/accounts/${accountId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ replyToContacts: true }),
  })
  expect(res.status).toBe(401)
  expect(await stored()).toBe(false)
})

test("мусор вместо значения не принимается", async () => {
  const res = await patch(ownerCookie, { replyToContacts: "да" })
  expect(res.status).toBe(422)
  expect(await stored()).toBe(false)
})
