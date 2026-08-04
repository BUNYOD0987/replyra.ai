import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, cleanupByEmail, expect, register, test, testEmail } from "./helpers"

let email: string
let userId: string
let workspaceId: string

beforeAll(async () => {
  email = testEmail()
  await register(email)
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  userId = u.id
  const [ws] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, userId))
  workspaceId = ws.id
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("у незабаненного владельца воркспейс отвечает", async () => {
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned(workspaceId)).toBe(false)
})

test("бан владельца замораживает его воркспейс", async () => {
  const { banUser } = await import("../src/services/ban")
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  await banUser(userId, userId, "Нарушение оферты")
  expect(await isOwnerBanned(workspaceId)).toBe(true)
})

test("разбан размораживает", async () => {
  const { unbanUser } = await import("../src/services/ban")
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  await unbanUser(userId)
  expect(await isOwnerBanned(workspaceId)).toBe(false)
})

test("несуществующий воркспейс не считается забаненным", async () => {
  const { isOwnerBanned } = await import("../src/services/workspace-ban")
  expect(await isOwnerBanned("00000000-0000-0000-0000-000000000000")).toBe(false)
})
