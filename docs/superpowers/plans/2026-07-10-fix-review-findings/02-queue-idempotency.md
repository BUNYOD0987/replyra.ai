# Queue Idempotency & Lifecycle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Make the BullMQ workers in `apps/queue` safe under retries: no duplicate user/assistant messages, no double-billed usage events, no duplicate Telegram sends, atomic message+conversation writes, a length assertion in ingestion, and a clean producer-connection shutdown. All six review findings are resolved here; the executor makes no design decisions.

**Architecture:** A bun monorepo ("replyra"). `apps/queue` runs 4 BullMQ Workers (maintenance, ingestion, telegram-inbound, telegram-outbound) on one shared ioredis connection (`apps/queue/src/redis.ts`). Producers enqueue via `getQueue()` from `packages/queues` (shared lazy `producerConnection`). Persistence is Postgres via drizzle (`packages/db`, `db` client + `schema` barrel). The inbound worker saves the user message, calls `generateAgentReply` (`@replyra/ai`), saves the assistant message + a `usage_events` row, and enqueues an outbound job; the outbound worker sends via grammy. Retries (`DEFAULT_JOB_OPTIONS.attempts: 5` in `packages/queues/src/producer.ts`) re-run the whole processor, so every DB write and the Telegram send must be idempotent **keyed to `job.id`**.

**Idempotency design (decided — do not revisit):**
- `messages.dedupe_key` (nullable, UNIQUE) + `usage_events.dedupe_key` (nullable, UNIQUE). Inbound worker writes with keys `tg-in:<jobId>:user`, `tg-in:<jobId>:assistant`, `tg-in:<jobId>` via `INSERT ... ON CONFLICT DO NOTHING`. Postgres treats NULLs as distinct, so rows without a key (web chat, etc.) are unaffected.
- New table `telegram_outbound_sends` (PK `job_id`): a send ledger. Outbound worker checks it before sending and records `tg-out:<jobId>` after a successful send; a retry that finds its row returns without resending.
- Outbound enqueue from the inbound worker uses a deterministic BullMQ `jobId: "in-<inboundJobId>"` so an inbound retry cannot enqueue a second outbound job. **BullMQ custom jobIds must not contain `:` and must not be pure integers** (verified in `node_modules/.bun/bullmq@5.79.2/node_modules/bullmq/dist/cjs/classes/job.js`, "Custom Id cannot contain :") — that is why the jobId uses a dash while DB dedupe keys use colons.
- Write order in the inbound worker stays as-is (user message saved before generation — useful for dashboards); dedupe keys make each write a no-op on retry. Known accepted limitation: if a retry regenerates a *different* reply text after the assistant message was already persisted, the stored text wins (ON CONFLICT DO NOTHING) — do not "fix" this.

**Tech Stack:** bun 1.3.14 workspaces, TypeScript 5.9, BullMQ 5.79.2, ioredis 5.x, drizzle-orm 0.45 (postgres-js driver, `max: 1` pool), drizzle-kit 0.31, zod 4, grammy 1.44, biome 1.9, `bun test` (with `mock.module`).

## Global Constraints

- Work from repo root `/Users/macbookpro/development/better-than-zowy-ai`. All commands below are run from repo root unless a path is given.
- bun 1.3.x. **No new dependencies.** Do not run `bun install` unless a command fails asking for it.
- Tests run with `bun test <file>` (bun's runner picks up `*.test.ts`; the pre-existing `apps/queue/tests/enqueue.e2e.ts` is intentionally NOT a `.test.ts` file — leave it alone, it needs a live worker setup).
- Redis is only required for Task 5's test: start it with `docker compose up -d redis` (repo `docker-compose.yml` exposes `redis:7-alpine` on 6379). All other new tests mock `@replyra/db` / `@replyra/ai` / `grammy` with `mock.module` and need **no** Redis and **no** Postgres.
- Postgres/`DATABASE_URL` is NOT required for any test (they mock `@replyra/db`; schema tests import `packages/db/src/schema/*` directly, which has no client side-effect). `bun run db:generate` needs no DB either. `bun run db:migrate` needs a live DB — see Task 1 Step 4.
- Lint: `bunx biome lint apps/queue packages/queues packages/db` must exit 0 after every task (it is clean at baseline — verified). **Do NOT run `biome check` or `biome format --write`**: the repo's committed style (semicolons) predates the biome `semicolons: "asNeeded"` config, so `biome check` fails at baseline on untouched files. Match the existing style of each file you touch: semicolons, double quotes, trailing commas, 2-space indent.
- Types: after code tasks run `bun --filter '@replyra/queue' check-types` and `bun --filter '@replyra/queues' check-types` and `bun --filter '@replyra/db' check-types` (tsconfigs only include `src/**`, so test files are not type-checked by tsc — that is expected and fine).
- Conventional commits, one commit per task, ending with:
  `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`
- Do not modify `packages/db/drizzle/0000_calm_zombie.sql` or `packages/db/drizzle/0001_enable_vector.sql` (the latter is a hand-written migration that is deliberately absent from `meta/_journal.json`). A newly generated migration file may also start with the `0001_` prefix (journal next idx is 1) — that filename collision-in-prefix is harmless; do not rename anything.

**Verified facts the plan relies on (do not re-litigate):**
- Finding 3 resolution (investigated, no code change needed beyond a comment): BullMQ 5.79.2's `Worker` constructor calls `.duplicate({ connectionName })` on a provided ioredis instance to create its dedicated **blocking** connection (`dist/cjs/classes/worker.js`, `this.blockingConnection = new RedisConnection(...opts.connection...duplicate(...), { shared: false, blocking: true, ... })`). The shared client in `apps/queue/src/redis.ts` therefore only serves non-blocking commands and sharing it across the 4 Workers is safe. Task 5 documents this in a comment.
- `Queue.close()` on a Queue built from a shared ioredis instance does NOT quit that connection (`dist/cjs/classes/redis-connection.js` `close()` skips the client when `extraOptions.shared`), which is why `closeQueues()` in Task 5 must call `producerConnection.quit()` itself.
- ioredis `quit()` on a never-connected `lazyConnect` client resolves `"OK"` and disconnects (verified in `node_modules/.bun/ioredis@5.11.1/.../built/Redis.js` — quit with empty offline queue short-circuits).
- `bun test`'s `mock.module(specifier, factory)` resolves the specifier relative to the calling test file and intercepts every import that resolves to the same file — so mocking `"../src/services/telegram-conversation"` from `apps/queue/tests/` intercepts the worker's `"../services/telegram-conversation"` import.
- drizzle column introspection used in Task 1's test was verified against the installed drizzle-orm: `getTableColumns(t).col.isUnique`, `.primary`, `.hasDefault` all exist and behave as asserted.

---

### Task 1: DB schema — dedupe keys + outbound send ledger

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/chat.ts` (messages table, lines 29–43)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/billing.ts` (usageEvents table)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/telegram.ts` (new table)
- Create: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/tests/schema-idempotency.test.ts`
- Generated: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/drizzle/0001_*.sql` + `meta/*` (via drizzle-kit)

**Interfaces:**
- Produces: `messages.dedupeKey: text("dedupe_key").unique()` (nullable), `usageEvents.dedupeKey: text("dedupe_key").unique()` (nullable), `export const telegramOutboundSends` pgTable with `jobId` (text PK), `conversationId` (text nullable), `sentAt` (timestamptz default now, not null), `export type TelegramOutboundSend`.
- Consumed by: Tasks 2, 3, 4 via the `@replyra/db` schema barrel (`packages/db/src/schema/index.ts` already does `export * from "./telegram"` etc. — no barrel change needed).

- [ ] Step 1: Write the failing test at `/Users/macbookpro/development/better-than-zowy-ai/packages/db/tests/schema-idempotency.test.ts`:

```ts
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
```

- [ ] Step 2: Run and verify it fails:

```bash
bun test packages/db/tests/schema-idempotency.test.ts
```

Expected failure: `SyntaxError: Export named 'telegramOutboundSends' not found in module '.../packages/db/src/schema/telegram.ts'` (module-level import error fails the whole file; the dedupeKey assertions would also fail with `Received: undefined`).

- [ ] Step 3: Minimal implementation — three edits.

In `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/chat.ts`, inside the `messages` table, replace:

```ts
  tokensIn: integer("tokens_in").default(0).notNull(),
  tokensOut: integer("tokens_out").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
```

with:

```ts
  tokensIn: integer("tokens_in").default(0).notNull(),
  tokensOut: integer("tokens_out").default(0).notNull(),
  /** Idempotency key (e.g. `tg-in:<jobId>:user`) — dedupes queue-job retries. */
  dedupeKey: text("dedupe_key").unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
```

(That block appears once in the file — it is inside `messages`; the legacy `chatMessages` table has no `tokensIn` columns.)

In `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/billing.ts`, inside `usageEvents`, replace:

```ts
  kind: text("kind").notNull(), // message | embedding | ingestion
  qty: integer("qty").default(1).notNull(),
  metaJson: text("meta_json"),
```

with:

```ts
  kind: text("kind").notNull(), // message | embedding | ingestion
  qty: integer("qty").default(1).notNull(),
  metaJson: text("meta_json"),
  /** Idempotency key (e.g. `tg-in:<jobId>`) — dedupes queue-job retries. */
  dedupeKey: text("dedupe_key").unique(),
```

In `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/telegram.ts`, replace:

```ts
export type TelegramBot = typeof telegramBots.$inferSelect;
```

with:

```ts
/**
 * Outbound send ledger — one row per successfully delivered Telegram message,
 * keyed by the BullMQ job id (`tg-out:<jobId>`). A retry that finds its row
 * here must NOT resend (telegram-outbound.worker.ts).
 */
export const telegramOutboundSends = pgTable("telegram_outbound_sends", {
  jobId: text("job_id").primaryKey(),
  conversationId: text("conversation_id"),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
});

export type TelegramBot = typeof telegramBots.$inferSelect;
export type TelegramOutboundSend = typeof telegramOutboundSends.$inferSelect;
```

(`text` and `timestamp` are already imported at the top of telegram.ts.)

- [ ] Step 4: Run test, verify passes; generate the migration; type-check:

```bash
bun test packages/db/tests/schema-idempotency.test.ts   # expect: 3 pass, 0 fail
bun run db:generate                                     # drizzle-kit generate — no DB needed
bun --filter '@replyra/db' check-types
```

`db:generate` must report 1 new migration adding: `ALTER TABLE "messages" ADD COLUMN "dedupe_key" text` + unique constraint, same for `usage_events`, and `CREATE TABLE "telegram_outbound_sends"`. Inspect the new SQL file under `packages/db/drizzle/` and confirm it contains exactly those changes (no drops). Then apply it if a database is reachable: if `DATABASE_URL` is set in the shell or present in `apps/api/.env` or `apps/queue/.env`, run `DATABASE_URL=<that url> bun run db:migrate`. If no database is reachable, skip migrate (no test in this plan needs it) and say so in your final report.

- [ ] Step 5: Commit:

```bash
git add packages/db
git commit -m "feat(db): add message/usage dedupe keys and telegram outbound send ledger

Idempotency groundwork for queue-job retries: unique nullable dedupe_key on
messages and usage_events, plus telegram_outbound_sends keyed by BullMQ job id.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: `saveTelegramMessage` — transactional + dedupe-aware (findings 5 + 1-groundwork)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/services/telegram-conversation.ts` (lines 68–85, the `saveTelegramMessage` function)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/telegram-conversation.test.ts` (create)

**Interfaces:**
- Produces (new signature — the old 4th param `tokens: { tokensIn: number; tokensOut: number }` becomes an options bag; the only existing caller is updated in Task 3 and passes compatible object literals):

```ts
export async function saveTelegramMessage(
  conversationId: string,
  role: string,
  text: string,
  opts: { tokensIn?: number; tokensOut?: number; dedupeKey?: string } = {},
): Promise<{ inserted: boolean }>
```

- Consumes: `db.transaction` (drizzle postgres-js — available on the existing `db` export), `schema.messages.dedupeKey` from Task 1.

- [ ] Step 1: Write the failing test at `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/telegram-conversation.test.ts`:

```ts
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
```

- [ ] Step 2: Run and verify it fails:

```bash
bun test apps/queue/tests/telegram-conversation.test.ts
```

Expected: all 3 tests fail with `TypeError: db.insert is not a function` — the current implementation calls `db.insert(...)` directly, and the mock deliberately exposes only `db.transaction`. 0 pass, 3 fail.

- [ ] Step 3: Minimal implementation. In `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/services/telegram-conversation.ts`, replace the whole existing function:

```ts
export async function saveTelegramMessage(
  conversationId: string,
  role: string,
  text: string,
  tokens: { tokensIn: number; tokensOut: number } = { tokensIn: 0, tokensOut: 0 },
) {
  await db.insert(schema.messages).values({
    conversationId,
    role,
    partsJson: JSON.stringify([{ type: "text", text }]),
    tokensIn: tokens.tokensIn,
    tokensOut: tokens.tokensOut,
  });
  await db
    .update(schema.conversations)
    .set({ lastMessageAt: new Date() })
    .where(eq(schema.conversations.id, conversationId));
}
```

with:

```ts
/**
 * Persist a message and bump the conversation's lastMessageAt atomically.
 * `dedupeKey` (unique column) makes the write idempotent under BullMQ retries:
 * a duplicate insert is a no-op (ON CONFLICT DO NOTHING) and skips the bump.
 */
export async function saveTelegramMessage(
  conversationId: string,
  role: string,
  text: string,
  opts: { tokensIn?: number; tokensOut?: number; dedupeKey?: string } = {},
): Promise<{ inserted: boolean }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .insert(schema.messages)
      .values({
        conversationId,
        role,
        partsJson: JSON.stringify([{ type: "text", text }]),
        tokensIn: opts.tokensIn ?? 0,
        tokensOut: opts.tokensOut ?? 0,
        dedupeKey: opts.dedupeKey,
      })
      .onConflictDoNothing({ target: schema.messages.dedupeKey })
      .returning({ id: schema.messages.id });
    if (rows.length === 0) return { inserted: false }; // retry duplicate — already saved
    await tx
      .update(schema.conversations)
      .set({ lastMessageAt: new Date() })
      .where(eq(schema.conversations.id, conversationId));
    return { inserted: true };
  });
}
```

No import changes needed (`db`, `schema`, `eq` are already imported at the top of the file).

- [ ] Step 4: Run test, verify passes; lint and type-check:

```bash
bun test apps/queue/tests/telegram-conversation.test.ts    # expect: 3 pass, 0 fail
bunx biome lint apps/queue
bun --filter '@replyra/queue' check-types
```

Note: `check-types` compiles `src/**` only; the worker in `src/workers/telegram-inbound.worker.ts` still calls the old 4-arg shape `{ tokensIn, tokensOut }` — that literal is assignable to the new options bag, so tsc stays green before Task 3.

- [ ] Step 5: Commit:

```bash
git add apps/queue/src/services/telegram-conversation.ts apps/queue/tests/telegram-conversation.test.ts
git commit -m "fix(queue): make saveTelegramMessage transactional and retry-idempotent

Message insert + conversations.lastMessageAt bump now run in one db.transaction;
a unique dedupeKey turns retried inserts into no-ops that skip the bump.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Inbound worker — idempotency keyed to `job.id` (finding 1)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/workers/telegram-inbound.worker.ts` (lines 33–85)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/telegram-inbound.test.ts` (create)

**Interfaces:**
- Consumes: `saveTelegramMessage(conversationId, role, text, opts)` from Task 2; `schema.usageEvents.dedupeKey` from Task 1; `getQueue(QUEUE.telegramOutbound).add(name, data, { jobId })` (BullMQ `Queue.add` third arg).
- Produces: unchanged export `export async function processTelegramInbound(job: Job): Promise<{ ok: true }>`. Dedupe keys: user msg `tg-in:<jobId>:user`, assistant msg `tg-in:<jobId>:assistant`, usage event `tg-in:<jobId>`, outbound BullMQ jobId `in-<jobId>` (dash, not colon — BullMQ rejects `:` in custom jobIds).

- [ ] Step 1: Write the failing test at `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/telegram-inbound.test.ts`:

```ts
import { expect, mock, test } from "bun:test";
import type { Job } from "bullmq";
import * as schema from "@replyra/db/schema";
import * as queuesActual from "@replyra/queues";

// Sequential results: 1st select = agents lookup, 2nd = ready knowledge source.
const selectResults: unknown[][] = [
  [{ id: "a1", name: "Agent", systemPrompt: null, model: null, temperature: 70 }],
  [{ id: "kb1" }],
];
let selectCall = 0;
const usageInserts: Record<string, unknown>[] = [];
const usageConflicts: unknown[] = [];

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        where: (_w: unknown) => ({
          limit: async (_n: number) => selectResults[selectCall++] ?? [],
        }),
      }),
    }),
    insert: (_t: unknown) => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async (cfg: unknown) => {
          usageInserts.push(v);
          usageConflicts.push(cfg);
        },
      }),
    }),
  },
  schema,
}));

const saveCalls: unknown[][] = [];
mock.module("../src/services/telegram-conversation", () => ({
  loadTelegramConversation: async () => ({ id: "conv1" }),
  loadHistory: async () => [{ role: "user", content: "salom" }],
  saveTelegramMessage: async (...args: unknown[]) => {
    saveCalls.push(args);
    return { inserted: true };
  },
}));

mock.module("@replyra/ai", () => ({
  generateAgentReply: async () => ({
    text: "javob",
    usage: { inputTokens: 100, outputTokens: 50 },
  }),
}));

const addCalls: Array<{ name: string; data: unknown; opts: unknown }> = [];
mock.module("@replyra/queues", () => ({
  ...queuesActual,
  getQueue: () => ({
    add: async (name: string, data: unknown, opts?: unknown) => {
      addCalls.push({ name, data, opts });
      return { id: "queued" };
    },
  }),
}));

const { processTelegramInbound } = await import("../src/workers/telegram-inbound.worker");

test("inbound writes and outbound enqueue are idempotent per job.id", async () => {
  const job = {
    id: "job-42",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job;

  const res = await processTelegramInbound(job);
  expect(res).toEqual({ ok: true });

  // user + assistant messages carry job-scoped dedupe keys
  expect(saveCalls[0]).toEqual(["conv1", "user", "salom", { dedupeKey: "tg-in:job-42:user" }]);
  expect(saveCalls[1]?.[0]).toBe("conv1");
  expect(saveCalls[1]?.[1]).toBe("assistant");
  expect(saveCalls[1]?.[2]).toBe("javob");
  expect(saveCalls[1]?.[3]).toEqual({
    tokensIn: 100,
    tokensOut: 50,
    dedupeKey: "tg-in:job-42:assistant",
  });

  // usage event is inserted with ON CONFLICT DO NOTHING on its dedupe key
  expect(usageInserts[0]?.dedupeKey).toBe("tg-in:job-42");
  expect(usageInserts[0]?.qty).toBe(150);
  expect(usageConflicts[0]).toEqual({ target: schema.usageEvents.dedupeKey });

  // outbound enqueue uses a deterministic jobId so BullMQ drops retried adds
  expect(addCalls).toHaveLength(1);
  expect(addCalls[0]?.name).toBe("outbound");
  expect(addCalls[0]?.data).toEqual({
    botId: "b1",
    chatId: "555",
    conversationId: "conv1",
    text: "javob",
  });
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-job-42" });
});
```

- [ ] Step 2: Run and verify it fails:

```bash
bun test apps/queue/tests/telegram-inbound.test.ts
```

Expected failure at the first dedupe assertion: `expect(saveCalls[0]).toEqual(...)` — received `["conv1", "user", "salom"]` (no 4th arg in current code). 0 pass, 1 fail.

- [ ] Step 3: Minimal implementation — two edits in `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/workers/telegram-inbound.worker.ts`.

Edit A — replace:

```ts
  const conv = await loadTelegramConversation(
    d.workspaceId,
    d.agentId,
    d.chatId,
    d.contactName,
  );
  await saveTelegramMessage(conv.id, "user", d.text);
```

with:

```ts
  const conv = await loadTelegramConversation(
    d.workspaceId,
    d.agentId,
    d.chatId,
    d.contactName,
  );
  // All writes below are idempotent per BullMQ job: retries after a mid-flight
  // failure (e.g. generateAgentReply throwing) must not duplicate the user
  // message, the assistant message, the usage event, or the outbound job.
  const jobKey = String(job.id);
  await saveTelegramMessage(conv.id, "user", d.text, {
    dedupeKey: `tg-in:${jobKey}:user`,
  });
```

Edit B — replace:

```ts
  await saveTelegramMessage(conv.id, "assistant", reply.text, {
    tokensIn: reply.usage.inputTokens,
    tokensOut: reply.usage.outputTokens,
  });
  await db.insert(schema.usageEvents).values({
    workspaceId: d.workspaceId,
    kind: "message",
    qty: reply.usage.inputTokens + reply.usage.outputTokens,
  });

  const out: TelegramOutboundPayload = {
    botId: d.botId,
    chatId: d.chatId,
    conversationId: conv.id,
    text: reply.text,
  };
  await getQueue(QUEUE.telegramOutbound).add("outbound", out);
  return { ok: true };
```

with:

```ts
  await saveTelegramMessage(conv.id, "assistant", reply.text, {
    tokensIn: reply.usage.inputTokens,
    tokensOut: reply.usage.outputTokens,
    dedupeKey: `tg-in:${jobKey}:assistant`,
  });
  await db
    .insert(schema.usageEvents)
    .values({
      workspaceId: d.workspaceId,
      kind: "message",
      qty: reply.usage.inputTokens + reply.usage.outputTokens,
      dedupeKey: `tg-in:${jobKey}`,
    })
    .onConflictDoNothing({ target: schema.usageEvents.dedupeKey });

  const out: TelegramOutboundPayload = {
    botId: d.botId,
    chatId: d.chatId,
    conversationId: conv.id,
    text: reply.text,
  };
  // Deterministic jobId: BullMQ ignores an add() whose jobId already exists,
  // so a retried inbound job cannot enqueue a second outbound send. Dash, not
  // colon — BullMQ rejects custom ids containing ":".
  await getQueue(QUEUE.telegramOutbound).add("outbound", out, {
    jobId: `in-${jobKey}`,
  });
  return { ok: true };
```

No import changes needed.

- [ ] Step 4: Run tests, lint, type-check:

```bash
bun test apps/queue/tests/telegram-inbound.test.ts         # expect: 1 pass, 0 fail
bun test apps/queue/tests/telegram-conversation.test.ts    # still 3 pass
bunx biome lint apps/queue
bun --filter '@replyra/queue' check-types
```

- [ ] Step 5: Commit:

```bash
git add apps/queue/src/workers/telegram-inbound.worker.ts apps/queue/tests/telegram-inbound.test.ts
git commit -m "fix(queue): make telegram inbound processing idempotent per job.id

Retries no longer duplicate the user message, assistant message, or usage
event (dedupe keys + ON CONFLICT DO NOTHING) and cannot double-enqueue the
outbound send (deterministic BullMQ jobId).

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Outbound worker — send ledger keyed to `job.id` (finding 2)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/workers/telegram-outbound.worker.ts` (lines 13–38)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/telegram-outbound.test.ts` (create)

**Interfaces:**
- Consumes: `schema.telegramOutboundSends` from Task 1.
- Produces: unchanged export `export function makeOutboundProcessor(getWorker: () => Worker)` returning `(job: Job) => Promise<{ ok: true }>`. Ledger key format: `tg-out:<job.id>` (for inbound-originated jobs that is `tg-out:in-<inboundJobId>`).
- Semantics (decided): check ledger BEFORE loading the bot/sending; record ledger row AFTER a successful send with `onConflictDoNothing()` (no target — PK conflict). This closes the main duplicate window (send succeeded, then the worker crashed/lost the lock before completion). The residual window — crash between the Telegram API ack and the ledger insert — is unavoidable without Telegram-side idempotency; note it in the code comment, do not attempt to close it.

- [ ] Step 1: Write the failing test at `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/telegram-outbound.test.ts`:

```ts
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
```

- [ ] Step 2: Run and verify it fails:

```bash
bun test apps/queue/tests/telegram-outbound.test.ts
```

Expected: test 1 fails on `expect(sendInserts).toHaveLength(1)` (received length 0 — current code never writes send state); test 2 fails on `expect(sent).toEqual([])` (current code resends). Test 3 passes (existing behavior). 1 pass, 2 fail.

- [ ] Step 3: Minimal implementation. Replace the entire body of the returned processor in `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/workers/telegram-outbound.worker.ts`:

```ts
export function makeOutboundProcessor(getWorker: () => Worker) {
  return async function processTelegramOutbound(
    job: Job,
  ): Promise<{ ok: true }> {
    const d = telegramOutboundPayload.parse(job.data);
    const [rec] = await db
      .select()
      .from(schema.telegramBots)
      .where(eq(schema.telegramBots.id, d.botId))
      .limit(1);
    if (!rec) return { ok: true };

    const bot = new Bot(decryptSecret(rec.botTokenEncrypted));
    try {
      await bot.api.sendMessage(d.chatId, d.text);
    } catch (e) {
      if (e instanceof GrammyError && e.error_code === 429) {
        const retryMs = (e.parameters?.retry_after ?? 1) * 1000;
        await getWorker().rateLimit(retryMs);
        throw Worker.RateLimitError();
      }
      throw e;
    }
    return { ok: true };
  };
}
```

with:

```ts
export function makeOutboundProcessor(getWorker: () => Worker) {
  return async function processTelegramOutbound(
    job: Job,
  ): Promise<{ ok: true }> {
    const d = telegramOutboundPayload.parse(job.data);
    const sendKey = `tg-out:${job.id}`;

    // sendMessage is not idempotent on Telegram's side. The ledger row written
    // after a successful send makes a retried job (e.g. worker crashed or lost
    // its lock post-send) a no-op instead of a duplicate chat message. Residual
    // window: a crash between Telegram's ack and the insert below can still
    // resend once — unavoidable without provider-side idempotency keys.
    const [already] = await db
      .select({ jobId: schema.telegramOutboundSends.jobId })
      .from(schema.telegramOutboundSends)
      .where(eq(schema.telegramOutboundSends.jobId, sendKey))
      .limit(1);
    if (already) return { ok: true };

    const [rec] = await db
      .select()
      .from(schema.telegramBots)
      .where(eq(schema.telegramBots.id, d.botId))
      .limit(1);
    if (!rec) return { ok: true };

    const bot = new Bot(decryptSecret(rec.botTokenEncrypted));
    try {
      await bot.api.sendMessage(d.chatId, d.text);
    } catch (e) {
      if (e instanceof GrammyError && e.error_code === 429) {
        const retryMs = (e.parameters?.retry_after ?? 1) * 1000;
        await getWorker().rateLimit(retryMs);
        throw Worker.RateLimitError();
      }
      throw e;
    }

    await db
      .insert(schema.telegramOutboundSends)
      .values({ jobId: sendKey, conversationId: d.conversationId })
      .onConflictDoNothing();
    return { ok: true };
  };
}
```

No import changes needed.

- [ ] Step 4: Run tests, lint, type-check:

```bash
bun test apps/queue/tests/telegram-outbound.test.ts    # expect: 3 pass, 0 fail
bunx biome lint apps/queue
bun --filter '@replyra/queue' check-types
```

- [ ] Step 5: Commit:

```bash
git add apps/queue/src/workers/telegram-outbound.worker.ts apps/queue/tests/telegram-outbound.test.ts
git commit -m "fix(queue): dedupe telegram outbound sends via job-keyed ledger

Check telegram_outbound_sends before sending and record after a successful
send, so BullMQ retries of an already-delivered job no longer resend.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Producer connection lifecycle + document Worker connection sharing (findings 3 + 4)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/src/producer.ts`
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/src/index.ts` (line 12)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/index.ts` (lines 2, 17, 35–42)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/tests/close.test.ts` (create) — **requires Redis**: run `docker compose up -d redis` first.

**Interfaces:**
- Produces: `export async function closeQueues(): Promise<void>` from `@replyra/queues` — closes every memoized `Queue`, clears the memo map, then `producerConnection.quit()` (guarded by `status !== "end"`).
- Finding 3 resolution (investigated — decided, comment only): BullMQ 5.79.2 internally duplicates a provided ioredis instance for each Worker's blocking connection, so the shared connection in `apps/queue/src/index.ts` is safe. Add the explanatory comment; do NOT switch Workers to `connection.duplicate()`.

- [ ] Step 1: Write the failing test at `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/tests/close.test.ts`:

```ts
import { expect, test } from "bun:test";
// Requires a local Redis (docker compose up -d redis).
import { QUEUE, closeQueues, getQueue, producerConnection } from "../src";

test("closeQueues closes memoized queues and quits the shared producer connection", async () => {
  const q = getQueue(QUEUE.maintenance);
  expect(getQueue(QUEUE.maintenance)).toBe(q); // memoized
  await q.waitUntilReady();
  expect(producerConnection.status).toBe("ready");

  await closeQueues();

  if (producerConnection.status !== "end") {
    // ioredis flips to "end" on the close event just after quit() resolves.
    await new Promise<void>((resolve) => producerConnection.once("end", resolve));
  }
  expect(producerConnection.status).toBe("end");

  // Idempotent: a second call must not throw on the already-ended connection.
  await closeQueues();
});
```

- [ ] Step 2: Start Redis, run, verify it fails:

```bash
docker compose up -d redis
bun test packages/queues/tests/close.test.ts
```

Expected failure: `SyntaxError: Export named 'closeQueues' not found in module '.../packages/queues/src/index.ts'`. 0 pass, 1 fail.

- [ ] Step 3: Minimal implementation — three edits.

In `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/src/producer.ts`, append after the `getQueue` function:

```ts
/**
 * Graceful-shutdown hook for the producer side. `Queue.close()` never quits a
 * connection passed in as an ioredis instance (BullMQ marks it `shared`), so
 * the explicit `producerConnection.quit()` here is what actually releases the
 * socket. Safe to call when the lazy connection never opened: ioredis resolves
 * quit() immediately for a never-connected client.
 */
export async function closeQueues(): Promise<void> {
  const open = [...queues.values()];
  queues.clear();
  await Promise.all(open.map((q) => q.close()));
  if (producerConnection.status !== "end") {
    await producerConnection.quit();
  }
}
```

In `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/src/index.ts`, replace:

```ts
export { getQueue, DEFAULT_JOB_OPTIONS } from "./producer";
```

with:

```ts
export { getQueue, closeQueues, DEFAULT_JOB_OPTIONS } from "./producer";
```

In `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/index.ts`, replace:

```ts
import { Worker } from "bullmq";
import { QUEUE } from "@replyra/queues";
```

with:

```ts
import { Worker } from "bullmq";
import { closeQueues, QUEUE } from "@replyra/queues";
```

then replace:

```ts
const workers = [
```

with:

```ts
// Sharing one ioredis connection across Workers is safe: BullMQ v5 (verified
// in bullmq@5.79.2 dist/cjs/classes/worker.js) calls `connection.duplicate()`
// internally to create each Worker's dedicated *blocking* connection, so the
// shared client below only ever serves non-blocking commands.
const workers = [
```

then replace:

```ts
  await Promise.all(workers.map((w) => w.close())); // waits for active jobs
  await connection.quit();
  process.exit(0);
```

with:

```ts
  await Promise.all(workers.map((w) => w.close())); // waits for active jobs
  await closeQueues(); // producer side (getQueue): close Queues + quit shared producer connection
  await connection.quit();
  process.exit(0);
```

- [ ] Step 4: Run tests, lint, type-check:

```bash
bun test packages/queues/tests/close.test.ts       # expect: 1 pass, 0 fail
bun test packages/queues/tests/payloads.test.ts    # still 4 pass
bunx biome lint packages/queues apps/queue
bun --filter '@replyra/queues' check-types
bun --filter '@replyra/queue' check-types
```

- [ ] Step 5: Commit:

```bash
git add packages/queues/src/producer.ts packages/queues/src/index.ts packages/queues/tests/close.test.ts apps/queue/src/index.ts
git commit -m "fix(queues): close producer queues and connection on shutdown

Export closeQueues() from @replyra/queues and call it in the queue app's
shutdown path; previously the memoized producer connection leaked and was
masked by process.exit(0). Also document why one shared ioredis connection
across Workers is safe (BullMQ duplicates it for blocking ops internally).

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Ingestion worker — embeddings/chunks length assertion (finding 6)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/workers/ingestion.worker.ts` (lines 34–35)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/ingestion.test.ts` (create)

**Interfaces:**
- Resolution (decided): if `embedTexts` returns a different count than `chunkText` produced, throw `Error("embedding_count_mismatch: <n> embeddings for <m> chunks")` immediately after the `embedTexts` call. The existing catch block then marks the source `status: "error"` and rethrows so BullMQ retries — no other behavior change.
- Produces: unchanged export `export async function processIngestion(job: Job): Promise<{ ok: true; chunks: number }>`.

- [ ] Step 1: Write the failing test at `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/tests/ingestion.test.ts`:

```ts
import { expect, mock, test } from "bun:test";
import type { Job } from "bullmq";
import * as schema from "@replyra/db/schema";

const statusUpdates: Record<string, unknown>[] = [];
const chunkInserts: unknown[] = [];

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        where: (_w: unknown) => ({
          limit: async (_n: number) => [
            { id: "src1", workspaceId: "w1", type: "text", metaJson: null, status: "pending" },
          ],
        }),
      }),
    }),
    update: (_t: unknown) => ({
      set: (v: Record<string, unknown>) => ({
        where: async (_w: unknown) => {
          statusUpdates.push(v);
        },
      }),
    }),
    delete: (_t: unknown) => ({ where: async (_w: unknown) => {} }),
    insert: (_t: unknown) => ({
      values: async (v: unknown) => {
        chunkInserts.push(v);
      },
    }),
  },
  schema,
}));

mock.module("@replyra/ai", () => ({
  chunkText: (_t: string) => ["chunk-a", "chunk-b"],
  embedTexts: async (_values: string[]) => [[0.1, 0.2]], // 1 embedding for 2 chunks
}));

mock.module("../src/services/ingest", () => ({
  extractSourceText: async () => "some text",
}));

const { processIngestion } = await import("../src/workers/ingestion.worker");

test("throws embedding_count_mismatch when embeddings.length !== chunks.length", async () => {
  const job = {
    data: { sourceId: "src1", workspaceId: "w1" },
    updateProgress: async () => {},
  } as unknown as Job;

  await expect(processIngestion(job)).rejects.toThrow(/embedding_count_mismatch/);
  // no partial chunk rows were written
  expect(chunkInserts).toEqual([]);
  // the catch block marked the source as errored before rethrowing
  const last = statusUpdates.at(-1);
  expect(last?.status).toBe("error");
});
```

- [ ] Step 2: Run and verify it fails:

```bash
bun test apps/queue/tests/ingestion.test.ts
```

Expected failure: `Received promise that resolved instead of rejected` — the current code silently stores `embedding: undefined` for the second chunk and returns `{ ok: true, chunks: 2 }`. 0 pass, 1 fail.

- [ ] Step 3: Minimal implementation. In `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/workers/ingestion.worker.ts`, replace:

```ts
    const embeddings = await embedTexts(chunks);
    await job.updateProgress(80);
```

with:

```ts
    const embeddings = await embedTexts(chunks);
    if (embeddings.length !== chunks.length) {
      // Never zip mismatched arrays: chunks[i] would get embedding undefined
      // and become invisible to vector search. Fail the job instead.
      throw new Error(
        `embedding_count_mismatch: ${embeddings.length} embeddings for ${chunks.length} chunks`,
      );
    }
    await job.updateProgress(80);
```

- [ ] Step 4: Run tests, lint, type-check:

```bash
bun test apps/queue/tests/ingestion.test.ts    # expect: 1 pass, 0 fail
bunx biome lint apps/queue
bun --filter '@replyra/queue' check-types
```

- [ ] Step 5: Commit:

```bash
git add apps/queue/src/workers/ingestion.worker.ts apps/queue/tests/ingestion.test.ts
git commit -m "fix(queue): assert embeddings match chunk count during ingestion

embedTexts returning fewer vectors than chunks previously stored NULL
embeddings silently; now the job fails (source marked error) and retries.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Final verification (after Task 6)

- [ ] Run every suite added or touched by this plan and the pre-existing unit tests:

```bash
bun test packages/db/tests/schema-idempotency.test.ts \
         packages/queues/tests/payloads.test.ts \
         packages/queues/tests/close.test.ts \
         apps/queue/tests/telegram-conversation.test.ts \
         apps/queue/tests/telegram-inbound.test.ts \
         apps/queue/tests/telegram-outbound.test.ts \
         apps/queue/tests/ingestion.test.ts
```

Expected: 16 pass, 0 fail (3 schema + 4 payloads + 1 close + 3 conversation + 1 inbound + 3 outbound + 1 ingestion). (Do NOT run bare `bun test` at repo root — `apps/api/tests` are integration tests that need a running API server.)

- [ ] `bunx biome lint apps/queue packages/queues packages/db` → "No fixes applied", exit 0.
- [ ] `bun --filter '@replyra/db' check-types && bun --filter '@replyra/queues' check-types && bun --filter '@replyra/queue' check-types` → all pass.
- [ ] `git log --oneline -6` shows the six conventional commits from Tasks 1–6.
- [ ] Report whether `bun run db:migrate` was applied (Task 1 Step 4) or skipped for lack of a reachable `DATABASE_URL`; if skipped, flag it as the single remaining deploy step.
