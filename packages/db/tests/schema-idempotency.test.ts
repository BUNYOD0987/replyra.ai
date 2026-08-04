import { expect, test } from "bun:test"
import { getTableColumns } from "drizzle-orm"
import { auditLogs } from "../src/schema/audit"
import { user } from "../src/schema/auth"
import { usageEvents } from "../src/schema/billing"
import { messages } from "../src/schema/chat"
import { telegramOutboundSends } from "../src/schema/telegram"

test("messages.dedupeKey exists and is unique", () => {
  const cols = getTableColumns(messages)
  expect(cols.dedupeKey).toBeDefined()
  expect(cols.dedupeKey.isUnique).toBe(true)
  expect(cols.dedupeKey.notNull).toBe(false) // nullable — non-queue writers omit it
})

test("usageEvents.dedupeKey exists and is unique", () => {
  const cols = getTableColumns(usageEvents)
  expect(cols.dedupeKey).toBeDefined()
  expect(cols.dedupeKey.isUnique).toBe(true)
  expect(cols.dedupeKey.notNull).toBe(false)
})

test("telegram_outbound_sends is a send ledger keyed by job id", () => {
  const cols = getTableColumns(telegramOutboundSends)
  expect(cols.jobId.primary).toBe(true)
  expect(cols.conversationId).toBeDefined()
  expect(cols.sentAt.hasDefault).toBe(true)
  expect(cols.sentAt.notNull).toBe(true)
})

test("user несёт признак бана: дата, причина, кто забанил", () => {
  const cols = getTableColumns(user)
  // bannedAt — единственный признак состояния: null = не забанен.
  expect(cols.bannedAt).toBeDefined()
  expect(cols.bannedAt.notNull).toBe(false)
  expect(cols.banReason).toBeDefined()
  expect(cols.banReason.notNull).toBe(false)
  expect(cols.bannedBy).toBeDefined()
  expect(cols.bannedBy.notNull).toBe(false)
})

test("audit_logs.workspace_id nullable — запись переживает удаление воркспейса", () => {
  const cols = getTableColumns(auditLogs)
  expect(cols.workspaceId.notNull).toBe(false)
})
