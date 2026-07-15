import { beforeEach, expect, mock, test } from "bun:test";
import type { Job, Worker } from "bullmq";
import * as schema from "@replyra/db/schema";

let sendStateRows: unknown[] = [];
let botRows: unknown[] = [{ id: "b1", botTokenEncrypted: "enc" }];
const sent: Array<{ chatId: string; text: string }> = [];
const sendInserts: Record<string, unknown>[] = [];

mock.module("@replyra/db", () => ({
  db: {
    // Dispatch on the table object so call order doesn't matter.
    select: (_sel?: unknown) => ({
      from: (table: unknown) => ({
        where: (_w: unknown) => ({
          limit: async (_n: number) =>
            table === schema.telegramOutboundSends ? sendStateRows : botRows,
        }),
      }),
    }),
    insert: (_t: unknown) => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async () => {
          sendInserts.push(v);
        },
      }),
    }),
  },
  schema,
}));

mock.module("grammy", () => ({
  Bot: class {
    api = {
      sendMessage: async (chatId: string, text: string) => {
        sent.push({ chatId, text });
        return { message_id: 1 };
      },
    };
    // biome-ignore lint/complexity/noUselessConstructor: matches grammy's Bot(token) shape
    constructor(_token: string) {}
  },
  GrammyError: class extends Error {},
}));

mock.module("@replyra/shared", () => ({
  decryptSecret: (s: string) => `dec:${s}`,
}));

const { makeOutboundProcessor } = await import("../src/workers/telegram-outbound.worker");

const jobData = { botId: "b1", chatId: "555", conversationId: "conv1", text: "javob" };
const getWorker = () => {
  throw new Error("rateLimit must not be reached in these tests");
};

beforeEach(() => {
  sendStateRows = [];
  botRows = [{ id: "b1", botTokenEncrypted: "enc" }];
  sent.length = 0;
  sendInserts.length = 0;
});

test("first delivery: sends, then records send state keyed to job.id", async () => {
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker);
  const res = await process({ id: "in-42", data: jobData } as unknown as Job);
  expect(res).toEqual({ ok: true });
  expect(sent).toEqual([{ chatId: "555", text: "javob" }]);
  expect(sendInserts).toHaveLength(1);
  expect(sendInserts[0]?.jobId).toBe("tg-out:in-42");
  expect(sendInserts[0]?.conversationId).toBe("conv1");
});

test("retry after a recorded send: returns ok without resending", async () => {
  sendStateRows = [{ jobId: "tg-out:in-42" }];
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker);
  const res = await process({ id: "in-42", data: jobData } as unknown as Job);
  expect(res).toEqual({ ok: true });
  expect(sent).toEqual([]);
  expect(sendInserts).toEqual([]);
});

test("missing bot record: drops the job without sending or recording", async () => {
  botRows = [];
  const process = makeOutboundProcessor(getWorker as unknown as () => Worker);
  const res = await process({ id: "in-43", data: jobData } as unknown as Job);
  expect(res).toEqual({ ok: true });
  expect(sent).toEqual([]);
  expect(sendInserts).toEqual([]);
});
