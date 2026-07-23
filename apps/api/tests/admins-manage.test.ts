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

// Non-developer (a support-admin) must NOT manage admins.
let saEmail: string
let saCookie: string
const target = `target-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`

beforeAll(async () => {
  saEmail = testEmail()
  saCookie = cookieValue((await register(saEmail)).cookie)
  await db.insert(schema.platformAdmins).values({ email: saEmail.toLowerCase(), grantedBy: "boss@replyra.ai" })
})

afterAll(async () => {
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, saEmail.toLowerCase()))
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, target))
  await cleanupByEmail(saEmail)
})

test("support-admin is 403 on GET/POST/DELETE /admin/admins", async () => {
  const get = await fetch(`${API_URL}/admin/admins`, { headers: { cookie: saCookie } })
  expect(get.status).toBe(403)
  const post = await fetch(`${API_URL}/admin/admins`, {
    method: "POST",
    headers: { cookie: saCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ email: target }),
  })
  expect(post.status).toBe(403)
  const del = await fetch(`${API_URL}/admin/admins/${target}`, { method: "DELETE", headers: { cookie: saCookie } })
  expect(del.status).toBe(403)
})

// Developer happy-path — requires the API server to run with ADMIN_EMAILS
// containing this fixture email. Skips (with a warning) otherwise, so the
// suite stays green in envs that don't set it.
const DEV = "dev-fixture@replyra.test"
test("developer can add, list, and remove an admin", async () => {
  const devCookie = cookieValue((await register(DEV)).cookie)
  const me = await fetch(`${API_URL}/admin/me`, { headers: { cookie: devCookie } })
  const role = (await me.json()).role
  if (role !== "developer") {
    console.warn(`[skip] set ADMIN_EMAILS to include ${DEV} to exercise the developer path`)
    await cleanupByEmail(DEV)
    return
  }
  const add = await fetch(`${API_URL}/admin/admins`, {
    method: "POST",
    headers: { cookie: devCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ email: target.toUpperCase() }),
  })
  expect(add.status).toBe(200)
  const list = await (await fetch(`${API_URL}/admin/admins`, { headers: { cookie: devCookie } })).json()
  expect(list.some((r: { email: string }) => r.email === target)).toBe(true) // stored lowercased
  const del = await fetch(`${API_URL}/admin/admins/${target}`, { method: "DELETE", headers: { cookie: devCookie } })
  expect(del.status).toBe(200)
  await cleanupByEmail(DEV)
})
