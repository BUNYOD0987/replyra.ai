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

beforeAll(async () => {
  adminEmail = testEmail()
  adminCookie = cookieValue((await register(adminEmail)).cookie)
  await db.insert(schema.platformAdmins).values({
    email: adminEmail.toLowerCase(),
    grantedBy: "boss@replyra.ai",
  })
  userEmail = testEmail()
  userCookie = cookieValue((await register(userEmail)).cookie)
})

afterAll(async () => {
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, adminEmail.toLowerCase()))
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
  for (const path of ["/admin/overview", "/admin/payments", "/admin/audit", "/admin/crm", "/admin/errors"]) {
    const res = await fetch(`${API_URL}${path}`, { headers: { cookie: adminCookie } })
    expect(res.status).toBe(403)
  }
})

test("plain user is 403 on support", async () => {
  const res = await fetch(`${API_URL}/admin/support`, { headers: { cookie: userCookie } })
  expect(res.status).toBe(403)
})
