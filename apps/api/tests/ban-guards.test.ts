import { afterAll, beforeAll, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { checkBanAction, isProtectedTarget, recordPlatformAction } from "../src/services/ban"

/**
 * Решения гейта проверяются здесь, а не HTTP-запросом: ADMIN_EMAILS читается
 * в процессе API, и подделать роль developer снаружи нельзя. Та же причина, по
 * которой admin-auth.test.ts гоняет isDeveloperEmail в процессе, а
 * admin-support-tier.test.ts через HTTP проверяет только отказы.
 */

const SAVED = process.env.ADMIN_EMAILS

beforeAll(() => {
  process.env.ADMIN_EMAILS = "owner@replyra.ai, second@replyra.ai"
})

afterAll(() => {
  process.env.ADMIN_EMAILS = SAVED
})

const plain = { id: "u2", email: "client@example.com", bannedAt: null }
const banned = { id: "u3", email: "spammer@example.com", bannedAt: new Date() }

test("себя тронуть нельзя", () => {
  expect(isProtectedTarget({ id: "u1", email: "client@example.com" }, "u1")).toBe(true)
})

test("другого developer тронуть нельзя", () => {
  expect(isProtectedTarget({ id: "u2", email: "second@replyra.ai" }, "u1")).toBe(true)
})

test("регистр email не спасает от защиты", () => {
  expect(isProtectedTarget({ id: "u2", email: "Second@Replyra.AI" }, "u1")).toBe(true)
})

test("обычного пользователя тронуть можно", () => {
  expect(isProtectedTarget({ id: "u2", email: "client@example.com" }, "u1")).toBe(false)
})

test("бан обычного пользователя разрешён", () => {
  expect(checkBanAction("ban", plain, "u1")).toBe(null)
})

test("повторный бан отклоняется", () => {
  expect(checkBanAction("ban", banned, "u1")).toBe("already_banned")
})

test("разбан незабаненного отклоняется", () => {
  expect(checkBanAction("unban", plain, "u1")).toBe("not_banned")
})

test("разбан забаненного разрешён", () => {
  expect(checkBanAction("unban", banned, "u1")).toBe(null)
})

test("удаление незабаненного отклоняется — сначала бан", () => {
  expect(checkBanAction("delete", plain, "u1")).toBe("must_ban_first")
})

test("удаление забаненного разрешено", () => {
  expect(checkBanAction("delete", banned, "u1")).toBe(null)
})

test("защита цели важнее состояния бана", () => {
  // Себя нельзя даже разбанить: сначала отвечает защита, а не «не забанен».
  expect(checkBanAction("unban", { ...plain, id: "u1" }, "u1")).toBe("protected_user")
  expect(checkBanAction("delete", { ...banned, email: "second@replyra.ai" }, "u1")).toBe(
    "protected_user",
  )
})

test("платформенное действие пишется в аудит без воркспейса", async () => {
  // workspaceId = null — ради этого и снимали notNull с колонки: запись о
  // бане и удалении не принадлежит воркспейсу и обязана пережить его.
  const marker = `ban-guards-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  await recordPlatformAction(null, "user.ban", { email: marker })

  const rows = await db
    .select({ id: schema.auditLogs.id, workspaceId: schema.auditLogs.workspaceId })
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.payloadJson, JSON.stringify({ email: marker })))

  expect(rows.length).toBe(1)
  expect(rows[0].workspaceId).toBeNull()

  await db.delete(schema.auditLogs).where(eq(schema.auditLogs.id, rows[0].id))
})
