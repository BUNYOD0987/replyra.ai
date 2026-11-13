import { db, schema } from "@replyra/db"
import { MoyskladError, decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { connectMoysklad } from "../src/services/moysklad"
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
 * Подключение МойСклад: владелец вставляет токен, агент получает склад.
 * К настоящему МойСклад тесты не обращаются: проверка токена подменена.
 */
let email: string
let cookie: string
let workspaceId: string
let strangerEmail: string
let strangerCookie: string

const TOKEN = "moysklad-test-token-0123456789abcdef"
const okCheck = async () => ({ currency: "UZS" })

const status = async (c: string) =>
  (await (await fetch(`${API_URL}/moysklad`, { headers: { cookie: c } })).json()) as {
    connected: boolean
    status?: string
    lastError?: string | null
  }
const row = async () =>
  (
    await db
      .select()
      .from(schema.moyskladConnections)
      .where(eq(schema.moyskladConnections.workspaceId, workspaceId))
  )[0]

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  strangerEmail = testEmail()
  strangerCookie = cookieValue((await register(strangerEmail)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Sklad Agent", language: "ru" }),
  })
  workspaceId = ((await res.json()) as { workspaceId: string }).workspaceId
})

afterAll(async () => {
  await db
    .delete(schema.moyskladConnections)
    .where(eq(schema.moyskladConnections.workspaceId, workspaceId))
  await cleanupByEmail(email)
  await cleanupByEmail(strangerEmail)
})

test("пока склад не подключён — так и сказано", async () => {
  expect(await status(cookie)).toEqual({ connected: false })
})

test("токен, который МойСклад не принял, не сохраняется", async () => {
  const res = await connectMoysklad(workspaceId, TOKEN, {
    check: async () => {
      throw new MoyskladError("invalid_key", 401)
    },
  })
  expect(res).toEqual({ ok: false, error: "invalid_key" })
  expect(await row()).toBeUndefined()
})

test("принятый токен сохраняется зашифрованным вместе с валютой аккаунта", async () => {
  expect(await connectMoysklad(workspaceId, `  ${TOKEN}  `, { check: okCheck })).toEqual({
    ok: true,
  })
  const saved = await row()
  expect(saved?.status).toBe("active")
  expect(saved?.currency).toBe("UZS")
  expect(saved?.tokenEncrypted).not.toContain(TOKEN)
  expect(decryptSecret(saved?.tokenEncrypted ?? "")).toBe(TOKEN)
})

test("кабинет видит подключение, но токен наружу не отдаётся", async () => {
  const text = await (await fetch(`${API_URL}/moysklad`, { headers: { cookie } })).text()
  expect(JSON.parse(text)).toMatchObject({ connected: true, status: "active" })
  expect(text).not.toContain(TOKEN)
  expect(text).not.toContain("Encrypted")
})

test("новый токен заменяет старый, ошибка подключения сбрасывается", async () => {
  await db
    .update(schema.moyskladConnections)
    .set({ status: "error", lastError: "invalid_key" })
    .where(eq(schema.moyskladConnections.workspaceId, workspaceId))
  expect(await status(cookie)).toMatchObject({
    connected: true,
    status: "error",
    lastError: "invalid_key",
  })

  const NEXT = "moysklad-test-token-next-9876543210"
  expect(
    await connectMoysklad(workspaceId, NEXT, { check: async () => ({ currency: null }) }),
  ).toEqual({ ok: true })
  const rows = await db
    .select()
    .from(schema.moyskladConnections)
    .where(eq(schema.moyskladConnections.workspaceId, workspaceId))
  expect(rows).toHaveLength(1)
  expect(decryptSecret(rows[0]?.tokenEncrypted ?? "")).toBe(NEXT)
  expect(rows[0]?.status).toBe("active")
  expect(rows[0]?.lastError).toBeNull()
})

test("чужой воркспейс подключения не видит", async () => {
  expect(await status(strangerCookie)).toEqual({ connected: false })
})

test("отключение удаляет токен; повторное — не ошибка", async () => {
  const del = () => fetch(`${API_URL}/moysklad`, { method: "DELETE", headers: { cookie } })
  expect((await del()).status).toBe(204)
  expect(await row()).toBeUndefined()
  expect((await del()).status).toBe(204)
})

test("без входа и с пустым токеном до МойСклад дело не доходит", async () => {
  expect((await fetch(`${API_URL}/moysklad`)).status).toBe(401)
  const post = (body: unknown, c?: string) =>
    fetch(`${API_URL}/moysklad`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(c ? { cookie: c } : {}) },
      body: JSON.stringify(body),
    })
  expect((await post({ token: TOKEN })).status).toBe(401)
  expect((await post({ token: "" }, cookie)).status).toBe(422)
  expect((await post({ token: "короткий" }, cookie)).status).toBe(422)
})
