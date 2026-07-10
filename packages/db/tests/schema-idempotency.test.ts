import { expect, test } from "bun:test";
import { getTableColumns } from "drizzle-orm";
import { usageEvents } from "../src/schema/billing";
import { messages } from "../src/schema/chat";
import { telegramOutboundSends } from "../src/schema/telegram";

test("messages.dedupeKey exists and is unique", () => {
  const cols = getTableColumns(messages);
  expect(cols.dedupeKey).toBeDefined();
  expect(cols.dedupeKey.isUnique).toBe(true);
  expect(cols.dedupeKey.notNull).toBe(false); // nullable — non-queue writers omit it
});

test("usageEvents.dedupeKey exists and is unique", () => {
  const cols = getTableColumns(usageEvents);
  expect(cols.dedupeKey).toBeDefined();
  expect(cols.dedupeKey.isUnique).toBe(true);
  expect(cols.dedupeKey.notNull).toBe(false);
});

test("telegram_outbound_sends is a send ledger keyed by job id", () => {
  const cols = getTableColumns(telegramOutboundSends);
  expect(cols.jobId.primary).toBe(true);
  expect(cols.conversationId).toBeDefined();
  expect(cols.sentAt.hasDefault).toBe(true);
  expect(cols.sentAt.notNull).toBe(true);
});
