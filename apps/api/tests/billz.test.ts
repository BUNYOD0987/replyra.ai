import { db, schema } from "@replyra/db"
import { BillzError, decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { connectBillz } from "../src/services/billz"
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
 * Подключение BILLZ: владелец вставляет ключ интеграции, агент получает склад.
 *
 * К настоящему BILLZ тесты не обращаются (правило их документации — боевой API
 * только с разрешения владельца). Вход по ключу подменён: проверяется, что мы
 * делаем с его результатом. По HTTP гоняются только пути, которые до BILLZ не
 * доходят.
 */
let email: string
let cookie: string
let workspaceId: string
let strangerEmail: string
let strangerCookie: string

const KEY = "billz-test-secret-key-0123456789"
const okLogin = async () => ({
  accessToken: "acc-token-1",
  expiresAt: Date.now() + 15 * 86_400_000,
})

const status = async (c: string) =>
  (await (await fetch(`${API_URL}/billz`, { headers: { cookie: c } })).json()) as {
    connected: boolean
    status?: string
    lastError?: string | null
  }
const row = async () =>
  (
    await db
      .select()
      .from(schema.billzConnections)
      .where(eq(schema.billzConnections.workspaceId, workspaceId))
  )[0]

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  strangerEmail = testEmail()
  strangerCookie = cookieValue((await register(strangerEmail)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Billz Agent", language: "ru" }),
  })
  workspaceId = ((await res.json()) as { workspaceId: string }).workspaceId
})

afterAll(async () => {
  await db
    .delete(schema.billzConnections)
    .where(eq(schema.billzConnections.workspaceId, workspaceId))
  await cleanupByEmail(email)
  await cleanupByEmail(strangerEmail)
})

test("пока склад не подключён — так и сказано", async () => {
  expect(await status(cookie)).toEqual({ connected: false })
})

test("ключ, который BILLZ не принял, не сохраняется", async () => {
  const res = await connectBillz(workspaceId, KEY, {
    login: async () => {
      throw new BillzError("invalid_key", 401)
    },
  })
  expect(res).toEqual({ ok: false, error: "invalid_key" })
  expect(await row()).toBeUndefined()
})

test("принятый ключ сохраняется зашифрованным вместе с токеном", async () => {
  expect(await connectBillz(workspaceId, `  ${KEY}  `, { login: okLogin })).toEqual({ ok: true })

  const saved = await row()
  expect(saved?.status).toBe("active")
  // В базе нет ни ключа, ни токена открытым текстом.
  expect(saved?.secretKeyEncrypted).not.toContain(KEY)
  expect(decryptSecret(saved?.secretKeyEncrypted ?? "")).toBe(KEY)
  expect(saved?.accessTokenEncrypted).not.toContain("acc-token-1")
  expect(decryptSecret(saved?.accessTokenEncrypted ?? "")).toBe("acc-token-1")
  expect(saved?.tokenExpiresAt?.getTime()).toBeGreaterThan(Date.now())
})

test("кабинет видит подключение, но ключ наружу не отдаётся", async () => {
  const res = await fetch(`${API_URL}/billz`, { headers: { cookie } })
  const text = await res.text()
  expect(JSON.parse(text)).toMatchObject({ connected: true, status: "active" })
  expect(text).not.toContain(KEY)
  expect(text).not.toContain("acc-token-1")
  expect(text).not.toContain("Encrypted")
})

test("новый ключ заменяет старый: подключение у воркспейса одно", async () => {
  const NEXT = "billz-test-secret-key-next-987654"
  expect(await connectBillz(workspaceId, NEXT, { login: okLogin })).toEqual({ ok: true })
  const rows = await db
    .select()
    .from(schema.billzConnections)
    .where(eq(schema.billzConnections.workspaceId, workspaceId))
  expect(rows).toHaveLength(1)
  expect(decryptSecret(rows[0]?.secretKeyEncrypted ?? "")).toBe(NEXT)
})

test("ошибка подключения видна владельцу и сбрасывается новым ключом", async () => {
  await db
    .update(schema.billzConnections)
    .set({ status: "error", lastError: "forbidden" })
    .where(eq(schema.billzConnections.workspaceId, workspaceId))
  expect(await status(cookie)).toMatchObject({
    connected: true,
    status: "error",
    lastError: "forbidden",
  })

  await connectBillz(workspaceId, KEY, { login: okLogin })
  expect(await status(cookie)).toMatchObject({ connected: true, status: "active", lastError: null })
})

test("чужой воркспейс подключения не видит", async () => {
  expect(await status(strangerCookie)).toEqual({ connected: false })
})

test("BILLZ недоступен при подключении — это не «неверный ключ», старое подключение цело", async () => {
  const res = await connectBillz(workspaceId, "billz-another-key-000000000000", {
    login: async () => {
      throw new BillzError("unavailable")
    },
  })
  expect(res).toEqual({ ok: false, error: "unavailable" })
  expect(decryptSecret((await row())?.secretKeyEncrypted ?? "")).toBe(KEY)
})

test("отключение удаляет ключ; повторное — не ошибка", async () => {
  const del = () => fetch(`${API_URL}/billz`, { method: "DELETE", headers: { cookie } })
  expect((await del()).status).toBe(204)
  expect(await row()).toBeUndefined()
  expect(await status(cookie)).toEqual({ connected: false })
  expect((await del()).status).toBe(204)
})

test("без входа и с пустым ключом до BILLZ дело не доходит", async () => {
  expect((await fetch(`${API_URL}/billz`)).status).toBe(401)
  const post = (body: unknown, c?: string) =>
    fetch(`${API_URL}/billz`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(c ? { cookie: c } : {}) },
      body: JSON.stringify(body),
    })
  expect((await post({ secretKey: KEY })).status).toBe(401)
  expect((await post({ secretKey: "" }, cookie)).status).toBe(422)
  expect((await post({ secretKey: "короткий" }, cookie)).status).toBe(422)
  expect((await post({}, cookie)).status).toBe(422)
})
