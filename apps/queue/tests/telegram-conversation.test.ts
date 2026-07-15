import { beforeEach, expect, mock, test } from "bun:test";
import * as schema from "@replyra/db/schema";

// Mutable state driving the fake drizzle transaction.
let insertReturns: Array<{ id: string }> = [{ id: "m1" }];
const calls = {
  txUsed: false,
  insertValues: [] as Record<string, unknown>[],
  conflictTargets: [] as unknown[],
  updates: 0,
};

const tx = {
  insert: (_table: unknown) => ({
    values: (v: Record<string, unknown>) => {
      calls.insertValues.push(v);
      return {
        onConflictDoNothing: (cfg: unknown) => {
          calls.conflictTargets.push(cfg);
          return { returning: async (_sel: unknown) => insertReturns };
        },
      };
    },
  }),
  update: (_table: unknown) => ({
    set: (_v: unknown) => ({
      where: async (_w: unknown) => {
        calls.updates += 1;
        return [];
      },
    }),
  }),
};

mock.module("@replyra/db", () => ({
  db: {
    transaction: async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => {
      calls.txUsed = true;
      return fn(tx);
    },
  },
  schema,
}));

const { saveTelegramMessage } = await import("../src/services/telegram-conversation");

beforeEach(() => {
  insertReturns = [{ id: "m1" }];
  calls.txUsed = false;
  calls.insertValues.length = 0;
  calls.conflictTargets.length = 0;
  calls.updates = 0;
});

test("wraps message insert + lastMessageAt update in one transaction", async () => {
  const res = await saveTelegramMessage("c1", "user", "salom", {
    dedupeKey: "tg-in:1:user",
  });
  expect(calls.txUsed).toBe(true);
  expect(calls.insertValues[0]?.dedupeKey).toBe("tg-in:1:user");
  expect(calls.insertValues[0]?.partsJson).toBe(JSON.stringify([{ type: "text", text: "salom" }]));
  expect(calls.updates).toBe(1);
  expect(res).toEqual({ inserted: true });
});

test("duplicate dedupeKey: no lastMessageAt update, reports not inserted", async () => {
  insertReturns = []; // ON CONFLICT DO NOTHING returned no row
  const res = await saveTelegramMessage("c1", "user", "salom", {
    dedupeKey: "tg-in:1:user",
  });
  expect(calls.updates).toBe(0);
  expect(res).toEqual({ inserted: false });
});

test("tokens default to 0 and dedupeKey is optional", async () => {
  await saveTelegramMessage("c1", "assistant", "javob");
  expect(calls.insertValues[0]?.tokensIn).toBe(0);
  expect(calls.insertValues[0]?.tokensOut).toBe(0);
  expect(calls.insertValues[0]?.dedupeKey).toBeUndefined();
  expect(calls.updates).toBe(1);
});
