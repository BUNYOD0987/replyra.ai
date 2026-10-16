import { afterAll, afterEach, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import {
  canHelpUsers,
  isDeveloper,
  isDeveloperEmail,
  isSupportAdmin,
  platformRole,
} from "../src/lib/admin"

const saEmail = `sa-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`
const boss = { id: "boss-id", email: "boss@replyra.ai" }
const random = { id: "random-id", email: "random@x.com" }

/** Аккаунт напрямую в базе: роль admin принадлежит аккаунту, а не адресу. */
async function createUser(email: string): Promise<{ id: string; email: string }> {
  const [u] = await db
    .insert(schema.user)
    .values({ email, name: "Support Admin" })
    .returning({ id: schema.user.id })
  return { id: u.id, email }
}

afterEach(() => {
  process.env.ADMIN_USER_IDS = ""
})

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

test("isDeveloper: с ADMIN_USER_IDS решает id, а не адрес", () => {
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  // Без id — по-старому, по адресу: выкатка не запирает владельца.
  expect(isDeveloper(boss)).toBe(true)
  expect(isDeveloper({ id: "someone-else", email: "boss@replyra.ai" })).toBe(true)

  process.env.ADMIN_USER_IDS = "boss-id"
  expect(isDeveloper(boss)).toBe(true)
  // Чужой аккаунт на тот же адрес (владелец удалил свой, кто-то занял email).
  expect(isDeveloper({ id: "someone-else", email: "boss@replyra.ai" })).toBe(false)
  expect(isDeveloper(null)).toBe(false)
})

test("isSupportAdmin: true only when a row exists for this account", async () => {
  const sa = await createUser(saEmail)
  expect(await isSupportAdmin(sa)).toBe(false) // аккаунт есть, роли нет
  await db.insert(schema.platformAdmins).values({ userId: sa.id, grantedBy: "boss@replyra.ai" })
  expect(await isSupportAdmin(sa)).toBe(true)
})

test("canHelpUsers: developer OR support-admin", async () => {
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  const [sa] = await db.select().from(schema.user).where(eq(schema.user.email, saEmail))
  expect(await canHelpUsers(boss)).toBe(true) // developer
  expect(await canHelpUsers(sa)).toBe(true) // support-admin
  expect(await canHelpUsers(random)).toBe(false)
})

test("platformRole: developer wins over admin, else null", async () => {
  const [sa] = await db.select().from(schema.user).where(eq(schema.user.email, saEmail))
  process.env.ADMIN_EMAILS = saEmail // same account is both dev(env) and in table
  expect(await platformRole(sa)).toBe("developer")
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  expect(await platformRole(sa)).toBe("admin")
  expect(await platformRole(random)).toBe(null)
})

test("роль admin уходит вместе с аккаунтом: повторная регистрация на адрес её не получает", async () => {
  const email = `sa-reuse-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`
  process.env.ADMIN_EMAILS = "boss@replyra.ai"
  try {
    const first = await createUser(email)
    await db
      .insert(schema.platformAdmins)
      .values({ userId: first.id, grantedBy: "boss@replyra.ai" })
    expect(await platformRole(first)).toBe("admin")

    await db.delete(schema.user).where(eq(schema.user.id, first.id))
    const left = await db
      .select()
      .from(schema.platformAdmins)
      .where(eq(schema.platformAdmins.userId, first.id))
    expect(left).toHaveLength(0)

    // Кто-то другой занял освободившийся адрес — это другой аккаунт без роли.
    const second = await createUser(email)
    expect(await platformRole(second)).toBe(null)
    expect(await canHelpUsers(second)).toBe(false)
  } finally {
    await db.delete(schema.user).where(eq(schema.user.email, email))
  }
})
