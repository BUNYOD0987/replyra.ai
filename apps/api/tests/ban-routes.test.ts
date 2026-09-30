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

/**
 * Через HTTP проверяем только отказы: роль developer читается из ADMIN_EMAILS
 * в процессе API, и получить её снаружи нельзя. Так же устроен
 * admin-support-tier.test.ts. Сами правила гейта — в ban-guards.test.ts.
 */

let adminEmail: string
let adminCookie: string
let userEmail: string
let userCookie: string
let victimId: string

/** Выдать роль admin аккаунту с этим адресом (роль — у аккаунта, не у email). */
async function grantAdmin(email: string) {
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  await db.insert(schema.platformAdmins).values({ userId: u.id, grantedBy: "boss@replyra.ai" })
}

const ROUTES = (id: string) => [
  { path: `/admin/users/${id}/ban`, method: "POST", body: { reason: "нельзя" } },
  { path: `/admin/users/${id}/unban`, method: "POST", body: null },
  { path: `/admin/users/${id}`, method: "DELETE", body: null },
]

beforeAll(async () => {
  adminEmail = testEmail()
  adminCookie = cookieValue((await register(adminEmail)).cookie)
  await grantAdmin(adminEmail)

  userEmail = testEmail()
  userCookie = cookieValue((await register(userEmail)).cookie)
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, userEmail))
  victimId = u.id
})

afterAll(async () => {
  // Роль admin уносит каскад вместе с аккаунтом.
  await cleanupByEmail(adminEmail)
  await cleanupByEmail(userEmail)
})

test("консоль поддержки (роль admin) получает 403 на всех трёх маршрутах", async () => {
  const me = await fetch(`${API_URL}/admin/me`, { headers: { cookie: adminCookie } })
  expect((await me.json()).role).toBe("admin")

  for (const r of ROUTES(victimId)) {
    const res = await fetch(`${API_URL}${r.path}`, {
      method: r.method,
      headers: r.body
        ? { "Content-Type": "application/json", cookie: adminCookie }
        : { cookie: adminCookie },
      body: r.body ? JSON.stringify(r.body) : undefined,
    })
    expect(res.status).toBe(403)
  }
})

test("обычный пользователь получает 403 на всех трёх маршрутах", async () => {
  for (const r of ROUTES(victimId)) {
    const res = await fetch(`${API_URL}${r.path}`, {
      method: r.method,
      headers: r.body
        ? { "Content-Type": "application/json", cookie: userCookie }
        : { cookie: userCookie },
      body: r.body ? JSON.stringify(r.body) : undefined,
    })
    expect(res.status).toBe(403)
  }
})

test("без авторизации — 401", async () => {
  for (const r of ROUTES(victimId)) {
    const res = await fetch(`${API_URL}${r.path}`, {
      method: r.method,
      headers: r.body ? { "Content-Type": "application/json" } : undefined,
      body: r.body ? JSON.stringify(r.body) : undefined,
    })
    expect(res.status).toBe(401)
  }
})

test("отказ приходит раньше поиска пользователя — несуществующий id тоже 403", async () => {
  // Гейт стоит до обращения к базе, поэтому чужой id не отличить от своего:
  // посторонний не может перебором выяснить, какие пользователи существуют.
  const res = await fetch(`${API_URL}/admin/users/no-such-user/ban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: userCookie },
    body: JSON.stringify({ reason: "нельзя" }),
  })
  expect(res.status).toBe(403)
})
