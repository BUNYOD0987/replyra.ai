import { expect, test } from "bun:test";
import { QUEUE, ingestionPayload, maintenancePayload } from "../src";

test("QUEUE has stable string names", () => {
  expect(QUEUE.ingestion).toBe("ingestion");
  expect(QUEUE.telegramOutbound).toBe("telegram-outbound");
  expect(QUEUE.maintenance).toBe("maintenance");
});

test("ingestionPayload rejects missing workspaceId", () => {
  expect(ingestionPayload.safeParse({ sourceId: "s1" }).success).toBe(false);
  expect(ingestionPayload.safeParse({ sourceId: "s1", workspaceId: "w1" }).success).toBe(true);
});

test("maintenancePayload requires task + at", () => {
  expect(maintenancePayload.safeParse({ task: "ping", at: 1 }).success).toBe(true);
  expect(maintenancePayload.safeParse({ task: "ping" }).success).toBe(false);
});
