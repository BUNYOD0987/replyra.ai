import { afterAll, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { canHelpUsers, isDeveloperEmail, isSupportAdmin, platformRole } from "../src/lib/admin"

const saEmail = `sa-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`

afterAll(async () => {
  await db.delete(schema.platformAdmins).where(eq(schema.platformAdmins.email, saEmail))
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
  await db.insert(schema.platformAdmins).values({ email: saEmail, grantedBy: "boss@replyra.ai" })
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
