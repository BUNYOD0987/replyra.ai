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
  testEmail,
} from "./helpers"

let email: string
let cookie: string
let userId: string

beforeAll(async () => {
  email = testEmail()
  const res = await register(email)
  cookie = cookieValue(res.cookie)
  const [row] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  userId = row.id
})

afterAll(async () => {
  await cleanupByEmail(email)
})

async function signIn() {
  return fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email, password: "Test1234!" }),
  })
}

test("до бана вход работает", async () => {
  expect((await signIn()).status).toBe(200)
})

test("забаненный не входит и получает причину", async () => {
  const { banUser } = await import("../src/services/ban")
  await banUser(userId, userId, "Рассылка спама через агента")

  const res = await signIn()
  expect(res.status).toBe(403)
  const body = await res.json()
  expect(body.code).toBe("USER_BANNED")
  expect(body.message).toContain("Рассылка спама")
})

test("бан убил активные сессии — старая кука больше не работает", async () => {
  const res = await fetch(`${API_URL}/agents`, { headers: { cookie } })
  expect(res.status).toBe(401)
})

test("разбан возвращает вход", async () => {
  const { unbanUser } = await import("../src/services/ban")
  await unbanUser(userId)
  expect((await signIn()).status).toBe(200)
})
