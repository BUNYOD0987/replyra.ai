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

let adminEmail: string
let adminCookie: string
let userEmail: string
let userCookie: string

/** Выдать роль admin аккаунту с этим адресом (роль — у аккаунта, не у email). */
async function grantAdmin(email: string) {
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  await db.insert(schema.platformAdmins).values({ userId: u.id, grantedBy: "boss@replyra.ai" })
}

beforeAll(async () => {
  adminEmail = testEmail()
  adminCookie = cookieValue((await register(adminEmail)).cookie)
  await grantAdmin(adminEmail)
  userEmail = testEmail()
  userCookie = cookieValue((await register(userEmail)).cookie)
})

afterAll(async () => {
  // Роль admin уносит каскад вместе с аккаунтом.
  await cleanupByEmail(adminEmail)
  await cleanupByEmail(userEmail)
})

test("/admin/me → role 'admin' for a support-admin", async () => {
  const res = await fetch(`${API_URL}/admin/me`, { headers: { cookie: adminCookie } })
  expect(res.status).toBe(200)
  expect((await res.json()).role).toBe("admin")
})

test("/admin/me → role null for a plain user", async () => {
  const res = await fetch(`${API_URL}/admin/me`, { headers: { cookie: userCookie } })
  expect((await res.json()).role).toBe(null)
})

test("support-admin CAN read support and workspaces", async () => {
  for (const path of ["/admin/support", "/admin/workspaces"]) {
    const res = await fetch(`${API_URL}${path}`, { headers: { cookie: adminCookie } })
    expect(res.status).toBe(200)
  }
})

test("support-admin is 403 on developer-only data", async () => {
  for (const path of [
    "/admin/overview",
    "/admin/payments",
    "/admin/audit",
    "/admin/crm",
    "/admin/errors",
  ]) {
    const res = await fetch(`${API_URL}${path}`, { headers: { cookie: adminCookie } })
    expect(res.status).toBe(403)
  }
})

test("support-admin is 403 on plan change (PATCH /admin/workspaces/:id/plan)", async () => {
  // The developer-only gate fires before the workspace lookup, so any id 403s.
  const res = await fetch(`${API_URL}/admin/workspaces/any-workspace-id/plan`, {
    method: "PATCH",
    headers: { cookie: adminCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ plan: "pro" }),
  })
  expect(res.status).toBe(403)
})

test("plain user is 403 on support", async () => {
  const res = await fetch(`${API_URL}/admin/support`, { headers: { cookie: userCookie } })
  expect(res.status).toBe(403)
})

test("support-admin passes the gate on workspace detail (404 on bogus id, not 403)", async () => {
  const res = await fetch(`${API_URL}/admin/workspaces/nonexistent-id/detail`, {
    headers: { cookie: adminCookie },
  })
  expect(res.status).toBe(404) // gate passed → workspace lookup → not found
})

test("plain user is 403 on workspace detail", async () => {
  const res = await fetch(`${API_URL}/admin/workspaces/nonexistent-id/detail`, {
    headers: { cookie: userCookie },
  })
  expect(res.status).toBe(403)
})
