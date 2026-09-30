import { afterAll, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { canHelpUsers, isDeveloperEmail, isSupportAdmin, platformRole } from "../src/lib/admin"

const saEmail = `sa-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`

/** Аккаунт напрямую в базе: роль admin теперь принадлежит аккаунту, а не адресу. */
async function createUser(email: string): Promise<string> {
  const [u] = await db
    .insert(schema.user)
    .values({ email, name: "Support Admin" })
    .returning({ id: schema.user.id })
  return u.id
}

afterAll(async () => {
  // Роль уносит каскад вместе с аккаунтом.
  await db.delete(schema.user).where(eq(schema.user.email, saEmail))
})

test("isDeveloperEmail: matches ADMIN_EMAILS case-insensitively", () => {
  process.env.ADMIN_EMAILS = "Boss@Replyra.ai, other@x.com"
  expect(isDeveloperEmail("boss@replyra.ai")).toBe(true)
  expect(isDeveloperEmail("BOSS@replyra.ai")).toBe(true)
  expect(isDeveloperEmail("nope@x.com")).toBe(false)
  expect(isDeveloperEmail(null)).toBe(false)
})

test("isSupportAdmin: true only when a row exists (lowercased)", async () => {
  expect(await isSupportAdmin(saEmail)).toBe(false)
  const userId = await createUser(saEmail)
  expect(await isSupportAdmin(saEmail)).toBe(false) // аккаунт есть, роли нет
  await db.insert(schema.platformAdmins).values({ userId, grantedBy: "boss@replyra.ai" })
  expect(await isSupportAdmin(saEmail.toUpperCase())).toBe(true)
})

test("canHelpUsers: developer OR support-admin", async () => {
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  expect(await canHelpUsers("boss@replyra.ai")).toBe(true) // developer
  expect(await canHelpUsers(saEmail)).toBe(true) // support-admin
  expect(await canHelpUsers("random@x.com")).toBe(false)
})

test("platformRole: developer wins over admin, else null", async () => {
  process.env.ADMIN_EMAILS = saEmail // same email is both dev(env) and in table
  expect(await platformRole(saEmail)).toBe("developer")
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  expect(await platformRole(saEmail)).toBe("admin")
  expect(await platformRole("random@x.com")).toBe(null)
})

test("роль admin уходит вместе с аккаунтом: повторная регистрация на адрес её не получает", async () => {
  const email = `sa-reuse-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  try {
    const firstId = await createUser(email)
    await db.insert(schema.platformAdmins).values({ userId: firstId, grantedBy: "boss@replyra.ai" })
    expect(await platformRole(email)).toBe("admin")

    await db.delete(schema.user).where(eq(schema.user.id, firstId))
    const left = await db
      .select()
      .from(schema.platformAdmins)
      .where(eq(schema.platformAdmins.userId, firstId))
    expect(left).toHaveLength(0)

    // Кто-то другой занял освободившийся адрес — это другой аккаунт без роли.
    await createUser(email)
    expect(await platformRole(email)).toBe(null)
    expect(await canHelpUsers(email)).toBe(false)
  } finally {
    await db.delete(schema.user).where(eq(schema.user.email, email))
  }
})
