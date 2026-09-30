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

/** Выдать роль admin аккаунту с этим адресом (роль — у аккаунта, не у email). */
async function grantAdmin(email: string) {
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  await db.insert(schema.platformAdmins).values({ userId: u.id, grantedBy: "boss@replyra.ai" })
}

beforeAll(async () => {
  saEmail = testEmail()
  saCookie = cookieValue((await register(saEmail)).cookie)
  await grantAdmin(saEmail)
})

afterAll(async () => {
  // Роль admin уносит каскад вместе с аккаунтом.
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
  const del = await fetch(`${API_URL}/admin/admins/${target}`, {
    method: "DELETE",
    headers: { cookie: saCookie },
  })
  expect(del.status).toBe(403)
})

// Developer happy-path. VISIBLY skipped by default (reports as skipped, never as
// a passing-but-unasserted test). To run it, both must hold:
//   1. RUN_DEV_ADMIN_TEST=1 in the test process env, AND
//   2. the API server started with ADMIN_EMAILS including dev-fixture@replyra.test.
// If opted in but the server env is missing the fixture, this fails loudly
// (POST /admins 403s a non-developer) instead of silently passing.
const DEV = "dev-fixture@replyra.test"
test.skipIf(!process.env.RUN_DEV_ADMIN_TEST)(
  "developer can add, list, and remove an admin",
  async () => {
    const devCookie = cookieValue((await register(DEV)).cookie)
    const add = await fetch(`${API_URL}/admin/admins`, {
      method: "POST",
      headers: { cookie: devCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ email: target.toUpperCase() }),
    })
    expect(add.status).toBe(200)
    const list = await (
      await fetch(`${API_URL}/admin/admins`, { headers: { cookie: devCookie } })
    ).json()
    expect(list.some((r: { email: string }) => r.email === target)).toBe(true) // stored lowercased
    const del = await fetch(`${API_URL}/admin/admins/${target}`, {
      method: "DELETE",
      headers: { cookie: devCookie },
    })
    expect(del.status).toBe(200)
    await cleanupByEmail(DEV)
  },
)
