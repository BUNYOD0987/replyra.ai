# Billing Webhook Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close five code-review findings in the Payme/Click billing webhooks: (1+2) webhooks currently trust `workspaceId` taken from attacker-controllable payload fields, so a leaked `PAYME_KEY`/`CLICK_SECRET_KEY` lets an attacker activate subscriptions for arbitrary workspaces — fix by persisting a `checkout_sessions` row before redirect and only accepting webhook transactions that match a pending session; (3) the Click `complete` handler has a wrong comment ("status 2 = paid" is Payme terminology, not Click) and loose protocol handling — align it with Click's documented SHOP-API contract (action 0=prepare / 1=complete; request `error` field: 0 = paid, <0 = failed/cancelled; official response error-code table); (4) `.catch(() => {})` in the Click cancel path swallows DB failures while acking success to Click — log and return error `-7` so Click retries; (5) `plan` is duplicated between `subscriptions` and `workspaces` — make `subscriptions` the source of truth and `workspaces.plan` a denormalized cache updated in the same transaction.

**Architecture:** Bun monorepo (`bun@1.3.14`, turbo). API = ElysiaJS app at `apps/api` (entry `apps/api/src/index.ts`, listens on `PORT` from `apps/api/.env`, which is **3011**). DB = Postgres 17 via drizzle (`packages/db`, client exported as `db` + `schema` from `@replyra/db`). Shared plan definitions in `packages/shared/src/plans.ts` (`@replyra/shared`): `PlanId = "free" | "start" | "pro" | "business" | "enterprise"`, `PAID_PLANS = ["pro", "business"]`, pro = 790 000 UZS (= 79 000 000 tiyin), business = 2 490 000 UZS (= 249 000 000 tiyin). Billing services in `apps/api/src/services/billing.ts`; webhook modules in `apps/api/src/modules/billing/{payme,click}.ts`; checkout endpoint in `apps/api/src/modules/billing/index.ts`.

**Tech Stack:** TypeScript, ElysiaJS 1.4, drizzle-orm 0.45 + drizzle-kit 0.31, postgres.js (pool `max: 1` — drizzle `db.transaction` works fine on it), bun test, biome 1.9.

## Decisions already made (do NOT re-litigate)

1. **Checkout-session gate (findings 1+2).** New table `checkout_sessions`. `POST /billing/checkout` (authenticated) inserts a `pending` session (workspaceId, planId, provider, amount in tiyin, 24 h TTL) *before* returning the redirect URL. The redirect URL format is **unchanged** (Payme `ac.plan`/`ac.workspace` account fields and Click `merchant_trans_id = "planId:workspaceId"` are external contracts configured in the merchant cabinets). The webhooks then require a pending, unexpired session matching `(workspaceId, planId, provider)`; the session is marked `consumed` right after the payment row is created (the payment row, idempotent by `externalId`, owns the flow from then on). Missing session → Payme error `-31050 "Order not found."`, Click error `-5 "Order not found"`. This means a leaked webhook secret can no longer conjure payments/subscriptions for arbitrary workspace ids — only workspaces with a live, user-initiated checkout are reachable, and the workspace's existence is guaranteed by the session's FK.
2. **Click protocol (finding 3), resolved.** Click SHOP-API (docs.click.uz): `prepare` is `action=0`, `complete` is `action=1` — each endpoint must reject the other action with `-3 Action not found`. In the **complete request**, Click's `error` field reports the payment outcome on Click's side: `0` = paid, `< 0` = failed/cancelled by Click. There is **no** "status 2 = paid" in Click (that's Payme's transaction state) — the comment is deleted. When Click reports `error < 0`, the merchant marks the transaction cancelled and responds with error **`-9 Transaction cancelled`** (the documented code for a cancelled transaction; the current code checks the right field, so behaviour is kept, only made state-aware, logged, and given the correct response code). Merchant **response** codes are aligned to the official table: `0` Success, `-1` SIGN CHECK FAILED!, `-2` Incorrect parameter amount, `-3` Action not found, `-4` Already paid, `-5` User does not exist, `-6` Transaction does not exist, `-7` Failed to update, `-8` Error in request from Click, `-9` Transaction cancelled. (The old file used `-9` for amount mismatch and `-4/-5` shifted by one — wrong per the official table.) Idempotent replay of a successful `complete` keeps returning `0 Success` (existing test asserts this; returning an error on Click's retry of an already-confirmed payment would be worse). Responses now echo `click_trans_id`/`merchant_trans_id` from the request and return `merchant_prepare_id` (prepare) / `merchant_confirm_id` (complete) = our payment id, per the spec.
3. **Error swallowing (finding 4), resolved.** The cancel path's `.catch(() => {})` is replaced by a state-aware try/catch: `performed → cancelled` directly (legal refund transition in `isValidTransition`), otherwise `→ cancelling → cancelled`; on failure `console.error("[click] cancel transition failed", ...)` and respond `-7 "Failed to update"` so Click retries instead of believing a cancellation we never recorded. The confirm path's existing try/catch also gains a `console.error`.
4. **Plan duplication (finding 5), resolved.** `subscriptions.plan` is the **source of truth**; `workspaces.plan` is a denormalized cache. Writer audit (grep of `schema.subscriptions` and `schema.workspaces` across `apps/` and `packages/`): the *only* writer of `subscriptions` is `activateSubscription` in `apps/api/src/services/billing.ts`; the only writer of `workspaces.plan` is the signup hook in `apps/api/src/lib/auth.ts` (inserts `plan: "free"` — consistent, since a new user has no subscription and `getWorkspaceSubscription` defaults to free). All plan *reads* go through `getWorkspaceSubscription` (quota service, `/billing/subscription`); nothing reads `workspaces.plan` today, but it must not silently rot. Fix: `activateSubscription` runs in `db.transaction` and updates `workspaces.plan` in the same transaction (also in the idempotent branch, which heals any pre-existing drift). No other write path exists, so no other call sites need changes.

## Global Constraints

- Bun `1.3.14`; run everything with `bun` (never npm/npx — use `bunx` if a binary is needed).
- **No new dependencies.** Everything uses already-installed packages.
- Tests are **integration tests against a running API server**. `apps/api/tests/helpers.ts` reads `API_URL` (set to `http://localhost:3011` in `apps/api/.env`; bun auto-loads `.env` from the cwd for both `bun run` and `bun test`). `apps/api/.env` already contains `DATABASE_URL=postgresql://macbookpro@localhost:5432/replyra`, `PORT=3011`, `CLICK_SECRET_KEY=test_click_secret`, `PAYME_KEY=test_payme_key` — the test file's fallbacks match these. **Always run tests with cwd `apps/api`.**
- The server is started **without watch mode** in this plan — you MUST restart it after every change to `apps/api/src/**` (exact commands are repeated in every task; do not skip them).
- Test command shape: `cd /Users/macbookpro/development/better-than-zowy-ai/apps/api && bun test tests/billing.test.ts` (verified: `apps/api/package.json` has `"test": "bun test"`).
- `bunx biome check --write <changed files>` must pass on all files this plan touches before the final commit (repo-wide `biome check .` may have pre-existing noise — only ensure no NEW issues on touched files).
- Conventional commit messages; commit after each task. Work on branch `fix/billing-webhook-hardening`.
- Never edit files under `packages/db/drizzle/` by hand — only via `bun run db:generate`.
- Do not change the checkout URL formats in `generateCheckoutUrl` (external merchant-cabinet contracts).

## Preflight (do this once, before Task 1)

- [ ] Create the branch and verify the toolchain, DB, and server:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
git checkout -b fix/billing-webhook-hardening

# Postgres must be up (expect one row: "1"):
psql postgresql://macbookpro@localhost:5432/replyra -c "select 1"

# Redis is used by queue modules at boot:
redis-cli ping   # expect: PONG

# Start the API server (background, no watch):
pkill -f "bun run src/index.ts" 2>/dev/null || true
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
nohup bun run src/index.ts > /private/tmp/replyra-api.log 2>&1 &
sleep 2
curl -s http://localhost:3011/health
# expect: {"status":"ok","ts":<number>}
# If it fails, inspect /private/tmp/replyra-api.log.

# Baseline: the existing billing suite must be green before you change anything:
bun test tests/billing.test.ts
# expect: " 5 pass, 0 fail" (5 tests)

# Capture the typecheck baseline (pre-existing errors, if any, are NOT yours to fix):
bunx tsc --noEmit > /private/tmp/tsc-api-baseline.txt 2>&1 || true
cd /Users/macbookpro/development/better-than-zowy-ai/packages/db
bunx tsc --noEmit > /private/tmp/tsc-db-baseline.txt 2>&1 || true
```

---

### Task 1: `checkout_sessions` table + session service functions

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/billing.ts` (insert new table between `subscriptions` and `payments`; add type export at bottom)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/services/billing.ts` (lines 1–3 imports; insert new functions after `createPayment`, i.e. after line 61)
- Create: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/drizzle/0001_<generated-name>.sql` (via `bun run db:generate` — the numeric prefix may duplicate the manually-added `0001_enable_vector.sql`; that file is not in the journal and drizzle tracks by journal, so this is harmless)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/checkout-sessions.test.ts` (new)

**Interfaces:**
- Produces (in `apps/api/src/services/billing.ts`):
  - `createCheckoutSession(args: { workspaceId: string; planId: PlanId; provider: "click" | "payme" }): Promise<typeof schema.checkoutSessions.$inferSelect>`
  - `findPendingCheckoutSession(args: { workspaceId: string; planId: string; provider: "click" | "payme" }): Promise<typeof schema.checkoutSessions.$inferSelect | null>`
  - `consumeCheckoutSession(sessionId: string): Promise<typeof schema.checkoutSessions.$inferSelect | null>`
- Produces (in `packages/db/src/schema/billing.ts`): `checkoutSessions` pgTable, `CheckoutSession` type.
- Consumes: `getPlan`, `planPriceTiyin`, `PlanId` from `@replyra/shared`; `db`, `schema` from `@replyra/db`.

- [ ] **Step 1: Write the failing test.** Create `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/checkout-sessions.test.ts` with exactly:

```ts
import { and, eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import {
  consumeCheckoutSession,
  createCheckoutSession,
  findPendingCheckoutSession,
} from "../src/services/billing";
import {
  afterAll,
  API_URL,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers";

let email: string;
let cookie: string;
let wsId: string;

beforeAll(async () => {
  email = testEmail();
  cookie = cookieValue((await register(email)).cookie);
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Checkout Agent", language: "uz" }),
  });
  wsId = (await res.json()).workspaceId;
});

afterAll(async () => {
  await cleanupByEmail(email);
});

test("createCheckoutSession stores a pending session with the plan amount in tiyin", async () => {
  const session = await createCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "click",
  });
  expect(session.status).toBe("pending");
  expect(session.planId).toBe("pro");
  expect(session.provider).toBe("click");
  expect(session.amount).toBe(79_000_000); // 790 000 UZS in tiyin
  expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());
});

test("findPendingCheckoutSession finds pending sessions; consume hides them", async () => {
  const found = await findPendingCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "click",
  });
  expect(found).not.toBeNull();

  const consumed = await consumeCheckoutSession(found!.id);
  expect(consumed?.status).toBe("consumed");

  const after = await findPendingCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "click",
  });
  expect(after).toBeNull();
});

test("expired sessions are not returned", async () => {
  await db.insert(schema.checkoutSessions).values({
    workspaceId: wsId,
    planId: "business",
    provider: "payme",
    amount: 249_000_000,
    status: "pending",
    expiresAt: new Date(Date.now() - 1000),
  });
  const found = await findPendingCheckoutSession({
    workspaceId: wsId,
    planId: "business",
    provider: "payme",
  });
  expect(found).toBeNull();
});

test("POST /billing/checkout persists a pending checkout session", async () => {
  const res = await fetch(`${API_URL}/billing/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ planId: "pro", provider: "payme" }),
  });
  expect(res.status).toBe(200);
  const out = await res.json();
  expect(out.checkoutUrl).toContain(`ac.workspace=${wsId}`);

  const sessions = await db
    .select()
    .from(schema.checkoutSessions)
    .where(
      and(
        eq(schema.checkoutSessions.workspaceId, wsId),
        eq(schema.checkoutSessions.planId, "pro"),
        eq(schema.checkoutSessions.provider, "payme"),
        eq(schema.checkoutSessions.status, "pending"),
      ),
    );
  expect(sessions.length).toBe(1);
});
```

Note: the last test (`POST /billing/checkout persists…`) belongs to **Task 2** and will STILL FAIL at the end of Task 1. That is expected — Task 1 is done when the first three tests pass and only that one fails.

- [ ] **Step 2: Run the test to verify it fails.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/checkout-sessions.test.ts
```

Expected: non-zero exit; bun reports a module resolution/`SyntaxError: export named 'consumeCheckoutSession' not found` (or all 4 tests fail) because the service functions and `schema.checkoutSessions` do not exist yet.

- [ ] **Step 3: Write the implementation.**

3a. In `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/billing.ts`, Edit — old_string:

```ts
export const payments = pgTable("payments", {
```

new_string:

```ts
export const checkoutSessions = pgTable("checkout_sessions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  planId: text("plan_id").notNull(), // pro | business (paid plans only)
  provider: text("provider").notNull(), // click | payme
  amount: integer("amount").notNull(), // in tiyin (1/100 UZS)
  status: text("status").default("pending").notNull(), // pending | consumed
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const payments = pgTable("payments", {
```

3b. Same file, Edit — old_string:

```ts
export type Subscription = typeof subscriptions.$inferSelect;
```

new_string:

```ts
export type Subscription = typeof subscriptions.$inferSelect;
export type CheckoutSession = typeof checkoutSessions.$inferSelect;
```

(No barrel change needed: `packages/db/src/schema/index.ts` already does `export * from "./billing";`.)

3c. In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/services/billing.ts`, Edit — old_string:

```ts
import { eq, and, sql } from "drizzle-orm";
```

new_string:

```ts
import { eq, and, gt, desc, sql } from "drizzle-orm";
```

3d. Same file, Edit — old_string:

```ts
import { getPlan, type PlanId, BILLING_PERIOD_DAYS } from "@replyra/shared";
```

new_string:

```ts
import { getPlan, planPriceTiyin, type PlanId, BILLING_PERIOD_DAYS } from "@replyra/shared";
```

3e. Same file, Edit — old_string:

```ts
/**
 * Transition a payment to a new state.
```

new_string:

```ts
/** Checkout sessions are valid for 24 hours after being issued. */
const CHECKOUT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Record a checkout intent BEFORE redirecting the user to the provider.
 *
 * The Payme/Click webhooks only accept transactions that match a pending
 * session, so a leaked webhook secret (PAYME_KEY / CLICK_SECRET_KEY) cannot
 * activate subscriptions for arbitrary workspace ids.
 */
export async function createCheckoutSession(args: {
  workspaceId: string;
  planId: PlanId;
  provider: "click" | "payme";
}) {
  const plan = getPlan(args.planId);
  if (!plan) throw new Error(`UNKNOWN_PLAN:${args.planId}`);
  const [session] = await db
    .insert(schema.checkoutSessions)
    .values({
      workspaceId: args.workspaceId,
      planId: args.planId,
      provider: args.provider,
      amount: planPriceTiyin(plan),
      status: "pending",
      expiresAt: new Date(Date.now() + CHECKOUT_SESSION_TTL_MS),
    })
    .returning();
  return session;
}

/** Most recent pending, unexpired session for (workspace, plan, provider). */
export async function findPendingCheckoutSession(args: {
  workspaceId: string;
  planId: string;
  provider: "click" | "payme";
}) {
  const rows = await db
    .select()
    .from(schema.checkoutSessions)
    .where(
      and(
        eq(schema.checkoutSessions.workspaceId, args.workspaceId),
        eq(schema.checkoutSessions.planId, args.planId),
        eq(schema.checkoutSessions.provider, args.provider),
        eq(schema.checkoutSessions.status, "pending"),
        gt(schema.checkoutSessions.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.checkoutSessions.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Mark a session consumed once a payment row has been created for it — from
 * then on the payment row (idempotent by externalId) owns the flow.
 * Only flips pending sessions; returns null if it was already consumed.
 */
export async function consumeCheckoutSession(sessionId: string) {
  const [updated] = await db
    .update(schema.checkoutSessions)
    .set({ status: "consumed" })
    .where(
      and(
        eq(schema.checkoutSessions.id, sessionId),
        eq(schema.checkoutSessions.status, "pending"),
      ),
    )
    .returning();
  return updated ?? null;
}

/**
 * Transition a payment to a new state.
```

3f. Generate + apply the migration:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run db:generate
# expect output mentioning: 1 tables / checkout_sessions ... and
# "Your SQL migration file ➜ drizzle/0001_<name>.sql"
grep -l "checkout_sessions" packages/db/drizzle/0001_*.sql   # sanity: table is in the new file
DATABASE_URL=postgresql://macbookpro@localhost:5432/replyra bun run db:migrate
# expect: exits 0 (drizzle applies the new journal entry)
psql postgresql://macbookpro@localhost:5432/replyra -c "\d checkout_sessions" | head -5
# expect: the table description (id, workspace_id, plan_id, ...)
```

- [ ] **Step 4: Run the test to verify it passes (3 of 4).**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/checkout-sessions.test.ts
```

Expected: `3 pass, 1 fail` — the only failure is `POST /billing/checkout persists a pending checkout session` (endpoint not implemented until Task 2). If any of the other three fail, stop and fix before proceeding.

- [ ] **Step 5: Commit.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bunx biome check --write packages/db/src/schema/billing.ts apps/api/src/services/billing.ts apps/api/tests/checkout-sessions.test.ts
git add packages/db/src/schema/billing.ts packages/db/drizzle apps/api/src/services/billing.ts apps/api/tests/checkout-sessions.test.ts
git commit -m "feat(billing): add checkout_sessions table and session service functions

Sessions record checkout intent before redirect so webhooks can verify
that a transaction was user-initiated (pre-work for webhook hardening).

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: `POST /billing/checkout` persists a session before returning the redirect URL

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/index.ts` (imports at lines 1–4; handler body at lines 33–43)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/checkout-sessions.test.ts` (already written in Task 1 — the 4th test)

**Interfaces:** Consumes `createCheckoutSession` from `../../services/billing` (Task 1). No response-shape change: still `{ checkoutUrl, amountUZS }`.

- [ ] **Step 1: Failing test already exists** (Task 1, test `POST /billing/checkout persists a pending checkout session`).

- [ ] **Step 2: Run test to verify it fails.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/checkout-sessions.test.ts
```

Expected: `3 pass, 1 fail`, failing at `expect(sessions.length).toBe(1)` (received 0).

- [ ] **Step 3: Write minimal implementation.**

3a. In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/index.ts`, Edit — old_string:

```ts
import { requireUserWorkspace } from "../../services/workspace";
```

new_string:

```ts
import { createCheckoutSession } from "../../services/billing";
import { requireUserWorkspace } from "../../services/workspace";
```

3b. Same file, Edit — old_string:

```ts
      // The webhook owns the payment lifecycle (Click prepare / Payme
      // CreateTransaction insert the row), so checkout only builds the redirect
      // URL — no pre-created payment row to orphan.
      const checkoutUrl = generateCheckoutUrl(
```

new_string:

```ts
      // Record the checkout intent BEFORE handing out the redirect URL. The
      // webhooks (Click prepare / Payme CreateTransaction) only accept
      // transactions that match a pending session, so a leaked webhook secret
      // cannot activate subscriptions for arbitrary workspace ids.
      await createCheckoutSession({
        workspaceId: ws.id,
        planId: plan.id,
        provider: body.provider,
      });

      const checkoutUrl = generateCheckoutUrl(
```

3c. Restart the API server (mandatory — no watch mode):

```bash
pkill -f "bun run src/index.ts" 2>/dev/null || true
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
nohup bun run src/index.ts > /private/tmp/replyra-api.log 2>&1 &
sleep 2
curl -s http://localhost:3011/health   # expect {"status":"ok",...}
```

- [ ] **Step 4: Run tests to verify they pass.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/checkout-sessions.test.ts
# expect: 4 pass, 0 fail
bun test tests/billing.test.ts
# expect: 5 pass, 0 fail (webhooks not gated yet — old flow still green)
```

- [ ] **Step 5: Commit.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bunx biome check --write apps/api/src/modules/billing/index.ts
git add apps/api/src/modules/billing/index.ts
git commit -m "feat(billing): persist checkout session before payment redirect

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Click `prepare` requires a pending checkout session (finding 2)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/click.ts` (imports lines 3–8; prepare handler lines 42–57)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`

**Interfaces:** Consumes `findPendingCheckoutSession`, `consumeCheckoutSession` (Task 1). New rejection: prepare with no matching pending session → `{ error: -5, error_note: "Order not found" }`.

- [ ] **Step 1: Write the failing tests.**

1a. In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`, Edit — old_string (lines 73–80 of the current file; note `clickPost` does NOT send a cookie — the webhook is server-to-server):

```ts
async function clickPost(path: string, body: Record<string, string>) {
  const res = await fetch(`${API_URL}/billing/click/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}
```

new_string:

```ts
async function clickPost(path: string, body: Record<string, string>) {
  const res = await fetch(`${API_URL}/billing/click/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

/** Create a checkout session the way a real user would: via the API. */
async function checkout(provider: "click" | "payme", planId = "pro") {
  const res = await fetch(`${API_URL}/billing/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ planId, provider }),
  });
  expect(res.status).toBe(200);
  return res.json();
}
```

1b. Same file, Edit — old_string:

```ts
test("Click: prepare → complete activates exactly one subscription; replay is a no-op", async () => {
  const prep = await clickPost("prepare", clickBody());
  expect(prep.error).toBe(0);
```

new_string:

```ts
test("Click: prepare without a checkout session → -5 (order not found)", async () => {
  const out = await clickPost("prepare", clickBody({ click_trans_id: `CLK-NOSESS-${Date.now()}` }));
  expect(out.error).toBe(-5);
});

test("Click: prepare with forged workspace id → -5 (no session for that workspace)", async () => {
  const out = await clickPost(
    "prepare",
    clickBody({
      click_trans_id: `CLK-FORGED-${Date.now()}`,
      merchant_trans_id: `pro:${crypto.randomUUID()}`,
    }),
  );
  expect(out.error).toBe(-5);
});

test("Click: prepare → complete activates exactly one subscription; replay is a no-op", async () => {
  await checkout("click");
  const prep = await clickPost("prepare", clickBody());
  expect(prep.error).toBe(0);
```

- [ ] **Step 2: Run tests to verify the new ones fail.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
```

Expected: the two new tests FAIL (`expect(out.error).toBe(-5)` — received `0`, because prepare currently accepts anything, and the forged-workspace case may instead surface a 500/`undefined` from the FK violation). All previously passing tests still pass.

- [ ] **Step 3: Write minimal implementation.**

3a. In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/click.ts`, Edit — old_string:

```ts
import {
  createPayment,
  findPayment,
  transitionPayment,
  activateSubscription,
} from "../../services/billing";
```

new_string:

```ts
import {
  createPayment,
  findPayment,
  transitionPayment,
  activateSubscription,
  findPendingCheckoutSession,
  consumeCheckoutSession,
} from "../../services/billing";
```

3b. Same file, Edit — old_string:

```ts
      const amountTiyin = Number(body.amount) * 100;
      if (amountTiyin !== planPriceTiyin(plan)) {
        return clickResponse(set, -9, "Invalid amount");
      }
      const payment = await createPayment({
        workspaceId,
        provider: "click",
        amountUZS: plan.priceUZS,
        externalId,
        planId: plan.id,
      });

      return clickResponse(set, 0, "Success", Number(body.click_paydoc_id ?? 0), payment.id);
```

new_string:

```ts
      const amountTiyin = Number(body.amount) * 100;
      if (amountTiyin !== planPriceTiyin(plan)) {
        return clickResponse(set, -9, "Invalid amount");
      }

      // Only accept transactions that match a pending checkout session created
      // by an authenticated user (see services/billing.ts). A forged
      // merchant_trans_id cannot create payments for arbitrary workspace ids.
      const session = await findPendingCheckoutSession({
        workspaceId,
        planId: plan.id,
        provider: "click",
      });
      if (!session) return clickResponse(set, -5, "Order not found");

      const payment = await createPayment({
        workspaceId,
        provider: "click",
        amountUZS: plan.priceUZS,
        externalId,
        planId: plan.id,
      });
      await consumeCheckoutSession(session.id);

      return clickResponse(set, 0, "Success", Number(body.click_paydoc_id ?? 0), payment.id);
```

3c. Restart the API server:

```bash
pkill -f "bun run src/index.ts" 2>/dev/null || true
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
nohup bun run src/index.ts > /private/tmp/replyra-api.log 2>&1 &
sleep 2
curl -s http://localhost:3011/health   # expect {"status":"ok",...}
```

- [ ] **Step 4: Run tests to verify they pass.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
# expect: 7 pass, 0 fail
bun test tests/checkout-sessions.test.ts
# expect: 4 pass, 0 fail
```

- [ ] **Step 5: Commit.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bunx biome check --write apps/api/src/modules/billing/click.ts apps/api/tests/billing.test.ts
git add apps/api/src/modules/billing/click.ts apps/api/tests/billing.test.ts
git commit -m "fix(billing): require pending checkout session in Click prepare webhook

workspaceId from merchant_trans_id was trusted without validation; a
leaked CLICK_SECRET_KEY could create payments for arbitrary workspaces.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Payme `CheckPerformTransaction`/`CreateTransaction` require a pending checkout session (finding 1)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/payme.ts` (imports lines 2–7; `handleCheckPerform` lines 77–90; `handleCreate` lines 92–131; new helper next to `parsePlanFromAccount` at line 220)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`

**Interfaces:** Consumes `findPendingCheckoutSession`, `consumeCheckoutSession` (Task 1). New rejections: missing/empty `account.workspace` → `-31099 "Invalid account."`; no pending session → `-31050 "Order not found."`. New helper `parseWorkspaceFromAccount(account: unknown): string | null`.

- [ ] **Step 1: Write the failing tests.** In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`, Edit — old_string:

```ts
test("Payme: CheckPerform → allow, Create → state 1, Perform → state 2 + sub active (idempotent replay)", async () => {
  const txnId = "PAYME-TXN-2001";

  const check = await paymePost({ jsonrpc: "2.0", id: "1", method: "CheckPerformTransaction", params: { amount: PRO_TIYIN, account: acct() } });
```

new_string:

```ts
test("Payme: CheckPerform without a checkout session → -31050", async () => {
  const out = await paymePost({ jsonrpc: "2.0", id: "n1", method: "CheckPerformTransaction", params: { amount: PRO_TIYIN, account: acct() } });
  expect(out.error.code).toBe(-31050);
});

test("Payme: CreateTransaction without a checkout session → -31050", async () => {
  const out = await paymePost({ jsonrpc: "2.0", id: "n2", method: "CreateTransaction", params: { id: `PAYME-NOSESS-${Date.now()}`, time: 1, amount: PRO_TIYIN, account: acct() } });
  expect(out.error.code).toBe(-31050);
});

test("Payme: CheckPerform → allow, Create → state 1, Perform → state 2 + sub active (idempotent replay)", async () => {
  const txnId = "PAYME-TXN-2001";
  await checkout("payme");

  const check = await paymePost({ jsonrpc: "2.0", id: "1", method: "CheckPerformTransaction", params: { amount: PRO_TIYIN, account: acct() } });
```

(The two negative tests intentionally run BEFORE the flow test creates a payme session — test order within a bun test file is declaration order.)

- [ ] **Step 2: Run tests to verify the new ones fail.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
```

Expected: the two new Payme tests FAIL (`out.error` is undefined because the handlers currently return a success `result`). Everything else passes.

- [ ] **Step 3: Write minimal implementation.**

3a. In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/payme.ts`, Edit — old_string:

```ts
import {
  createPayment,
  findPayment,
  transitionPayment,
  activateSubscription,
} from "../../services/billing";
```

new_string:

```ts
import {
  createPayment,
  findPayment,
  transitionPayment,
  activateSubscription,
  findPendingCheckoutSession,
  consumeCheckoutSession,
} from "../../services/billing";
```

3b. Same file, Edit — old_string:

```ts
async function handleCheckPerform(params: PaymeParams, id: string) {
  const amount = Number(params.amount ?? 0);
  const planId = parsePlanFromAccount(params.account);

  if (!planId) return paymeError(id, -31099, "Invalid account.");
  const plan = getPlan(planId);
  if (!plan) return paymeError(id, -31050, "Plan not found.");

  if (amount !== planPriceTiyin(plan)) {
    return paymeError(id, -31001, "Incorrect amount.");
  }

  return { jsonrpc: "2.0", id, result: { allow: true, detail: {} } };
}
```

new_string:

```ts
async function handleCheckPerform(params: PaymeParams, id: string) {
  const amount = Number(params.amount ?? 0);
  const planId = parsePlanFromAccount(params.account);

  if (!planId) return paymeError(id, -31099, "Invalid account.");
  const plan = getPlan(planId);
  if (!plan) return paymeError(id, -31050, "Plan not found.");

  if (amount !== planPriceTiyin(plan)) {
    return paymeError(id, -31001, "Incorrect amount.");
  }

  // Only allow transactions that match a pending checkout session created by
  // an authenticated user. A leaked PAYME_KEY alone must not be enough to
  // activate subscriptions for arbitrary workspace ids.
  const workspaceId = parseWorkspaceFromAccount(params.account);
  if (!workspaceId) return paymeError(id, -31099, "Invalid account.");
  const session = await findPendingCheckoutSession({
    workspaceId,
    planId,
    provider: "payme",
  });
  if (!session) return paymeError(id, -31050, "Order not found.");

  return { jsonrpc: "2.0", id, result: { allow: true, detail: {} } };
}
```

3c. Same file, Edit — old_string:

```ts
  const planId = parsePlanFromAccount(params.account);
  if (!planId) return paymeError(id, -31099, "Invalid account.");

  const workspaceId = String((params.account as Record<string, string>)?.workspace ?? "");
  const plan = getPlan(planId);
  if (!plan) return paymeError(id, -31050, "Plan not found.");
  const payment = await createPayment({
    workspaceId,
    provider: "payme",
    amountUZS: plan.priceUZS,
    externalId,
    planId,
  });
```

new_string:

```ts
  const planId = parsePlanFromAccount(params.account);
  if (!planId) return paymeError(id, -31099, "Invalid account.");
  const workspaceId = parseWorkspaceFromAccount(params.account);
  if (!workspaceId) return paymeError(id, -31099, "Invalid account.");

  const plan = getPlan(planId);
  if (!plan) return paymeError(id, -31050, "Plan not found.");

  // Same gate as CheckPerformTransaction: a payment may only be created
  // against a pending checkout session (see services/billing.ts).
  const session = await findPendingCheckoutSession({
    workspaceId,
    planId,
    provider: "payme",
  });
  if (!session) return paymeError(id, -31050, "Order not found.");
  if (Number(params.amount ?? 0) !== session.amount) {
    return paymeError(id, -31001, "Incorrect amount.");
  }

  const payment = await createPayment({
    workspaceId,
    provider: "payme",
    amountUZS: plan.priceUZS,
    externalId,
    planId,
  });
  await consumeCheckoutSession(session.id);
```

3d. Same file, Edit — old_string:

```ts
function parsePlanFromMeta(metaJson: string | null): PlanId | null {
```

new_string:

```ts
function parseWorkspaceFromAccount(account: unknown): string | null {
  if (!account || typeof account !== "object") return null;
  const ws = (account as Record<string, unknown>).workspace;
  return typeof ws === "string" && ws.length > 0 ? ws : null;
}

function parsePlanFromMeta(metaJson: string | null): PlanId | null {
```

3e. Restart the API server:

```bash
pkill -f "bun run src/index.ts" 2>/dev/null || true
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
nohup bun run src/index.ts > /private/tmp/replyra-api.log 2>&1 &
sleep 2
curl -s http://localhost:3011/health   # expect {"status":"ok",...}
```

- [ ] **Step 4: Run tests to verify they pass.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
# expect: 9 pass, 0 fail
# (the final "wrong amount → -31001" test still passes: the amount check runs
# before the session check in handleCheckPerform)
```

- [ ] **Step 5: Commit.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bunx biome check --write apps/api/src/modules/billing/payme.ts apps/api/tests/billing.test.ts
git add apps/api/src/modules/billing/payme.ts apps/api/tests/billing.test.ts
git commit -m "fix(billing): require pending checkout session in Payme webhook

workspaceId from the webhook account payload was trusted without
validation; a leaked PAYME_KEY could activate arbitrary workspaces.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Click `complete` — correct protocol semantics + stop swallowing cancel errors (findings 3 + 4)

**Files:**
- Modify (full rewrite): `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/click.ts` — Read the file first, then `Write` the complete content below (it already incorporates Task 3's session gate).
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`

**Interfaces:**
- `verifyClickSignature(params: { click_trans_id: string; service_id: string; merchant_trans_id: string; amount: string; action: string; sign_time: string; sign_string: string }): boolean` (unchanged algorithm)
- `clickResponse(set: { status?: number | string }, req: { click_trans_id?: string; merchant_trans_id?: string }, error: number, note: string, ids?: { prepareId?: string; confirmId?: string })` — new response shape `{ click_trans_id, merchant_trans_id, merchant_prepare_id, merchant_confirm_id, error, error_note }` (spec-shaped; drops the bogus `click_paydoc_id` echo and no longer puts our payment id in `click_trans_id`).
- Behavior changes: wrong `action` → `-3`; complete on unknown transaction → `-6` (was `-5`); prepare amount mismatch → `-2` (was `-9`); Click-side `error < 0` in complete → payment cancelled (state-aware) and response `-9 Transaction cancelled`; DB failure during cancel/confirm → `console.error` + `-7 Failed to update` (was silently swallowed for cancel).

- [ ] **Step 1: Write the failing tests.** In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`, Edit — old_string:

```ts
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, wsId));
  expect(subs.length).toBe(1);
  expect(subs[0].plan).toBe("pro");
});
```

new_string:

```ts
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, wsId));
  expect(subs.length).toBe(1);
  expect(subs[0].plan).toBe("pro");
});

test("Click: prepare with wrong action → -3 (action not found)", async () => {
  const out = await clickPost("prepare", clickBody({ click_trans_id: `CLK-ACT-${Date.now()}`, action: "1" }));
  expect(out.error).toBe(-3);
});

test("Click: complete with Click-side error (<0) cancels the payment → -9", async () => {
  await checkout("click");
  const transId = `CLK-CANCEL-${Date.now()}`;

  const prep = await clickPost("prepare", clickBody({ click_trans_id: transId }));
  expect(prep.error).toBe(0);
  expect(prep.click_trans_id).toBe(transId);
  expect(typeof prep.merchant_prepare_id).toBe("string");

  const comp = await clickPost("complete", clickBody({ click_trans_id: transId, action: "1", error: "-1" }));
  expect(comp.error).toBe(-9);

  const rows = await db.select().from(schema.payments).where(eq(schema.payments.externalId, transId));
  expect(rows[0].status).toBe("cancelled");
});
```

- [ ] **Step 2: Run tests to verify the new ones fail.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
```

Expected: `9 pass, 2 fail`. Wrong-action test fails (`-3` expected, received `0` — prepare currently ignores `action`); cancel test fails (`-9` expected, received `0`, and `merchant_prepare_id` assertion may also fail since the old response puts the payment id in `click_trans_id`).

- [ ] **Step 3: Write the implementation.** First `Read` `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/modules/billing/click.ts`, then `Write` it with exactly this content:

```ts
import { Elysia, t } from "elysia";
import { createHash } from "node:crypto";
import {
  createPayment,
  findPayment,
  transitionPayment,
  activateSubscription,
  findPendingCheckoutSession,
  consumeCheckoutSession,
} from "../../services/billing";
import { getPlan, planPriceTiyin, type PlanId } from "@replyra/shared";

/**
 * Click Shop API integration.
 * Spec: docs.click.uz (SHOP-API).
 *
 * Two endpoints called by Click server-to-server:
 *  - POST /billing/click/prepare  — action=0 (pre-authorize)
 *  - POST /billing/click/complete — action=1 (confirm or cancel)
 *
 * In the *complete request*, Click's `error` field carries the payment outcome
 * on Click's side: 0 = paid, < 0 = failed/cancelled by Click. (Click has no
 * "state 2 = paid" — that is Payme terminology.)
 *
 * Auth: sign_string = md5(click_trans_id + service_id + secret_key +
 *                         merchant_trans_id + amount + action + sign_time)
 *
 * Merchant *response* `error` codes per the official SHOP-API table:
 *    0 Success                -5 User does not exist
 *   -1 SIGN CHECK FAILED!     -6 Transaction does not exist
 *   -2 Incorrect amount       -7 Failed to update
 *   -3 Action not found       -8 Error in request from Click
 *   -4 Already paid           -9 Transaction cancelled
 */

const prepareBody = t.Object({
  click_trans_id: t.String(),
  service_id: t.String(),
  click_paydoc_id: t.Optional(t.String()),
  merchant_trans_id: t.String(),
  amount: t.String(),
  action: t.String(),
  error: t.Optional(t.String()),
  error_note: t.Optional(t.String()),
  sign_time: t.String(),
  sign_string: t.String(),
});

const completeBody = t.Object({
  click_trans_id: t.String(),
  service_id: t.String(),
  click_paydoc_id: t.Optional(t.String()),
  merchant_trans_id: t.String(),
  merchant_prepare_id: t.Optional(t.String()),
  amount: t.String(),
  action: t.String(),
  error: t.Optional(t.String()),
  error_note: t.Optional(t.String()),
  sign_time: t.String(),
  sign_string: t.String(),
});

export const clickModule = new Elysia({ prefix: "/billing/click", tags: ["billing"] })
  .post(
    "/prepare",
    async ({ body, set }) => {
      if (!verifyClickSignature(body)) {
        return clickResponse(set, body, -1, "SIGN CHECK FAILED!");
      }
      // action=0 is Prepare; anything else on this endpoint is a protocol error.
      if (body.action !== "0") {
        return clickResponse(set, body, -3, "Action not found");
      }

      const externalId = String(body.click_trans_id);
      const existing = await findPayment("click", externalId);
      if (existing) {
        // Idempotent replay
        return clickResponse(set, body, 0, "Success", { prepareId: existing.id });
      }

      // merchant_trans_id is our composite "planId:workspaceId" (built by checkout).
      const [planId, workspaceId = ""] = String(body.merchant_trans_id).split(":");
      const plan = getPlan(planId);
      if (!plan) return clickResponse(set, body, -5, "User does not exist");

      const amountTiyin = Number(body.amount) * 100;
      if (amountTiyin !== planPriceTiyin(plan)) {
        return clickResponse(set, body, -2, "Incorrect parameter amount");
      }

      // Only accept transactions that match a pending checkout session created
      // by an authenticated user (see services/billing.ts). A forged
      // merchant_trans_id cannot create payments for arbitrary workspace ids.
      const session = await findPendingCheckoutSession({
        workspaceId,
        planId: plan.id,
        provider: "click",
      });
      if (!session) return clickResponse(set, body, -5, "Order not found");

      const payment = await createPayment({
        workspaceId,
        provider: "click",
        amountUZS: plan.priceUZS,
        externalId,
        planId: plan.id,
      });
      await consumeCheckoutSession(session.id);

      return clickResponse(set, body, 0, "Success", { prepareId: payment.id });
    },
    { body: prepareBody },
  )
  .post(
    "/complete",
    async ({ body, set }) => {
      if (!verifyClickSignature(body)) {
        return clickResponse(set, body, -1, "SIGN CHECK FAILED!");
      }
      // action=1 is Complete; anything else on this endpoint is a protocol error.
      if (body.action !== "1") {
        return clickResponse(set, body, -3, "Action not found");
      }

      const externalId = String(body.click_trans_id);
      const payment = await findPayment("click", externalId);
      if (!payment) {
        return clickResponse(set, body, -6, "Transaction does not exist");
      }

      // Click reports its payment outcome in `error`: 0 = paid, < 0 = failed
      // or cancelled on Click's side (there is no "status 2" in Click).
      const clickError = Number(body.error ?? 0);
      if (clickError < 0) {
        if (payment.status !== "cancelled") {
          try {
            if (payment.status === "performed") {
              // Refund: performed → cancelled is a legal direct transition.
              await transitionPayment(payment.id, "cancelled");
            } else {
              await transitionPayment(payment.id, "cancelling");
              await transitionPayment(payment.id, "cancelled");
            }
          } catch (err) {
            // Never swallow: if the DB update failed, tell Click so it retries
            // instead of acking a cancellation we never recorded.
            console.error("[click] cancel transition failed", payment.id, err);
            return clickResponse(set, body, -7, "Failed to update");
          }
        }
        return clickResponse(set, body, -9, "Transaction cancelled", { confirmId: payment.id });
      }

      if (payment.status === "performed") {
        // Idempotent replay — already confirmed
        return clickResponse(set, body, 0, "Success", { confirmId: payment.id });
      }
      if (payment.status === "cancelled") {
        return clickResponse(set, body, -9, "Transaction cancelled", { confirmId: payment.id });
      }

      // Confirm payment
      try {
        const performing = await transitionPayment(payment.id, "performing");
        await transitionPayment(performing.id, "performed");

        // Activate subscription
        const meta = JSON.parse(payment.metaJson ?? "{}");
        if (meta.planId) {
          await activateSubscription(payment.workspaceId, meta.planId as PlanId);
        }
        return clickResponse(set, body, 0, "Success", { confirmId: payment.id });
      } catch (err) {
        // Never swallow: surface the failure so Click retries the complete.
        console.error("[click] complete failed", payment.id, err);
        return clickResponse(set, body, -7, "Failed to update");
      }
    },
    { body: completeBody },
  );

// --- Helpers ---

/**
 * Verify the Click sign_string.
 * Format: md5(click_trans_id + service_id + secret_key + merchant_trans_id + amount + action + sign_time)
 */
function verifyClickSignature(params: {
  click_trans_id: string;
  service_id: string;
  merchant_trans_id: string;
  amount: string;
  action: string;
  sign_time: string;
  sign_string: string;
}): boolean {
  const secret = process.env.CLICK_SECRET_KEY;
  // Fail closed: the sign_string is the ONLY auth on this webhook. Without a
  // configured secret, any attacker could forge a valid signature over the
  // known fields and trigger subscription activation.
  if (!secret) return false;
  const raw = [
    params.click_trans_id,
    params.service_id,
    secret,
    params.merchant_trans_id,
    params.amount,
    params.action,
    params.sign_time,
  ].join("");
  const computed = createHash("md5").update(raw).digest("hex");
  return computed === params.sign_string;
}

/** Build a Click SHOP-API response, echoing Click's ids per the spec. */
function clickResponse(
  set: { status?: number | string },
  req: { click_trans_id?: string; merchant_trans_id?: string },
  error: number,
  note: string,
  ids: { prepareId?: string; confirmId?: string } = {},
) {
  set.status = 200;
  return {
    click_trans_id: req.click_trans_id ?? "",
    merchant_trans_id: req.merchant_trans_id ?? "",
    merchant_prepare_id: ids.prepareId ?? null,
    merchant_confirm_id: ids.confirmId ?? null,
    error,
    error_note: note,
  };
}
```

Then restart the API server:

```bash
pkill -f "bun run src/index.ts" 2>/dev/null || true
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
nohup bun run src/index.ts > /private/tmp/replyra-api.log 2>&1 &
sleep 2
curl -s http://localhost:3011/health   # expect {"status":"ok",...}
```

- [ ] **Step 4: Run tests to verify they pass.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
# expect: 11 pass, 0 fail
# (the pre-existing "bad signature → -1", session-gate "-5" tests, and the
# happy-path flow with replay must all still pass with the new response shape)
```

- [ ] **Step 5: Commit.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bunx biome check --write apps/api/src/modules/billing/click.ts apps/api/tests/billing.test.ts
git add apps/api/src/modules/billing/click.ts apps/api/tests/billing.test.ts
git commit -m "fix(billing): align Click complete with SHOP-API; stop swallowing cancel errors

- delete wrong 'status 2 = paid' comment (Payme terminology); document that
  Click's complete-request error field is the outcome (0 paid, <0 failed)
- validate action per endpoint (0=prepare, 1=complete) -> -3 otherwise
- align response error codes with the official SHOP-API table
- echo click_trans_id/merchant_trans_id; return merchant_prepare_id /
  merchant_confirm_id per spec
- cancel path: state-aware transitions, log failures and answer -7 so Click
  retries instead of acking an unrecorded cancellation

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: `workspaces.plan` = denormalized cache of `subscriptions.plan`, synced transactionally (finding 5)

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/services/billing.ts` (`activateSubscription`, currently lines 104–150 of the original file)
- Test: `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`

**Interfaces:** `activateSubscription(workspaceId: string, planId: PlanId)` — signature and return type (the subscription row) unchanged; now runs inside `db.transaction` and additionally updates `workspaces.plan`. Writer audit is in "Decisions already made" §4 — no other write path needs changes; do not add plan writes anywhere else.

- [ ] **Step 1: Write the failing tests.**

1a. In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/tests/billing.test.ts`, Edit (import `activateSubscription` for the direct-call test) — old_string:

```ts
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
```

new_string:

```ts
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import { activateSubscription } from "../src/services/billing";
```

1b. Same file, Edit (end-to-end: the Click webhook path must sync the cache) — old_string:

```ts
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, wsId));
  expect(subs.length).toBe(1);
  expect(subs[0].plan).toBe("pro");
});
```

new_string:

```ts
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, wsId));
  expect(subs.length).toBe(1);
  expect(subs[0].plan).toBe("pro");

  // workspaces.plan is a denormalized cache of subscriptions.plan (source of
  // truth) and must be updated in the same transaction.
  const ws = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, wsId));
  expect(ws[0].plan).toBe("pro");
});
```

1c. Same file, Edit (direct unit-level check, appended after the last test) — old_string:

```ts
test("Payme: CheckPerform with wrong amount → -31001", async () => {
  const out = await paymePost({ jsonrpc: "2.0", id: "1", method: "CheckPerformTransaction", params: { amount: 123, account: acct() } });
  expect(out.error.code).toBe(-31001);
});
```

new_string:

```ts
test("Payme: CheckPerform with wrong amount → -31001", async () => {
  const out = await paymePost({ jsonrpc: "2.0", id: "1", method: "CheckPerformTransaction", params: { amount: 123, account: acct() } });
  expect(out.error.code).toBe(-31001);
});

/* ── Plan denormalization (subscriptions = source of truth) ── */

test("activateSubscription keeps workspaces.plan in sync with subscriptions.plan", async () => {
  await activateSubscription(wsId, "business");

  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, wsId));
  const ws = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, wsId));
  expect(subs[0].plan).toBe("business");
  expect(ws[0].plan).toBe("business");
});
```

- [ ] **Step 2: Run tests to verify the new assertions fail.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
```

Expected: `10 pass, 2 fail` — the Click flow test fails at `expect(ws[0].plan).toBe("pro")` (received `"free"`), and the new sync test fails at `expect(ws[0].plan).toBe("business")` (received `"free"`).

- [ ] **Step 3: Write minimal implementation.** In `/Users/macbookpro/development/better-than-zowy-ai/apps/api/src/services/billing.ts`, Edit — old_string:

```ts
/**
 * Activate (or extend) the workspace subscription for a plan.
 * Idempotent: if the subscription is already on this plan and active, no-op.
 */
export async function activateSubscription(
  workspaceId: string,
  planId: PlanId,
) {
  const plan = getPlan(planId);
  if (!plan) throw new Error(`UNKNOWN_PLAN:${planId}`);

  const existing = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, workspaceId))
    .limit(1);

  const periodEnd = new Date(
    Date.now() + BILLING_PERIOD_DAYS * 24 * 60 * 60 * 1000,
  );

  if (existing[0]) {
    // Only update if the plan changed or the period ended
    const sub = existing[0];
    if (sub.plan === planId && sub.status === "active" && sub.periodEnd && sub.periodEnd > new Date()) {
      return sub; // idempotent — already active on this plan
    }
    const [updated] = await db
      .update(schema.subscriptions)
      .set({ plan: planId, status: "active", messageQuota: plan.messageQuota, periodEnd })
      .where(eq(schema.subscriptions.id, sub.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(schema.subscriptions)
    .values({
      workspaceId,
      plan: planId,
      status: "active",
      messageQuota: plan.messageQuota,
      periodEnd,
    })
    .returning();
  return created;
}
```

new_string:

```ts
/**
 * Activate (or extend) the workspace subscription for a plan.
 * Idempotent: if the subscription is already on this plan and active, no-op.
 *
 * `subscriptions.plan` is the SOURCE OF TRUTH for the workspace plan.
 * `workspaces.plan` is a denormalized cache of it and is updated in the SAME
 * transaction — never write one without the other. (The only other writer of
 * workspaces.plan is the signup hook in lib/auth.ts, which seeds "free" for a
 * brand-new workspace with no subscription.)
 */
export async function activateSubscription(
  workspaceId: string,
  planId: PlanId,
) {
  const plan = getPlan(planId);
  if (!plan) throw new Error(`UNKNOWN_PLAN:${planId}`);

  const periodEnd = new Date(
    Date.now() + BILLING_PERIOD_DAYS * 24 * 60 * 60 * 1000,
  );

  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.workspaceId, workspaceId))
      .limit(1);

    let subscription: typeof schema.subscriptions.$inferSelect;
    if (existing[0]) {
      const sub = existing[0];
      if (sub.plan === planId && sub.status === "active" && sub.periodEnd && sub.periodEnd > new Date()) {
        subscription = sub; // idempotent — already active on this plan
      } else {
        const [updated] = await tx
          .update(schema.subscriptions)
          .set({ plan: planId, status: "active", messageQuota: plan.messageQuota, periodEnd })
          .where(eq(schema.subscriptions.id, sub.id))
          .returning();
        subscription = updated;
      }
    } else {
      const [created] = await tx
        .insert(schema.subscriptions)
        .values({
          workspaceId,
          plan: planId,
          status: "active",
          messageQuota: plan.messageQuota,
          periodEnd,
        })
        .returning();
      subscription = created;
    }

    // Sync the denormalized cache (also on the idempotent path, so any
    // pre-existing drift self-heals on the next activation).
    await tx
      .update(schema.workspaces)
      .set({ plan: subscription.plan })
      .where(eq(schema.workspaces.id, workspaceId));

    return subscription;
  });
}
```

Then restart the API server (the webhook path in test 1b runs server-side):

```bash
pkill -f "bun run src/index.ts" 2>/dev/null || true
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
nohup bun run src/index.ts > /private/tmp/replyra-api.log 2>&1 &
sleep 2
curl -s http://localhost:3011/health   # expect {"status":"ok",...}
```

- [ ] **Step 4: Run tests to verify they pass.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bun test tests/billing.test.ts
# expect: 12 pass, 0 fail
```

- [ ] **Step 5: Commit.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bunx biome check --write apps/api/src/services/billing.ts apps/api/tests/billing.test.ts
git add apps/api/src/services/billing.ts apps/api/tests/billing.test.ts
git commit -m "fix(billing): sync workspaces.plan cache with subscriptions in one transaction

subscriptions.plan is the source of truth; workspaces.plan is a
denormalized cache that previously never got updated after activation.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 7: Final verification sweep

**Files:** none new — verification only.

- [ ] **Step 1: Restart the server on final code and run the full billing surface.**

```bash
pkill -f "bun run src/index.ts" 2>/dev/null || true
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
nohup bun run src/index.ts > /private/tmp/replyra-api.log 2>&1 &
sleep 2
curl -s http://localhost:3011/health   # expect {"status":"ok",...}

bun test tests/billing.test.ts tests/checkout-sessions.test.ts
# expect: 16 pass, 0 fail (12 + 4)

# Adjacent suites that share the auth/workspace fixtures must not regress:
bun test tests/auth.test.ts tests/quota.test.ts
# expect: same pass counts as on main (run them; all tests pass)
```

- [ ] **Step 2: Typecheck — no NEW errors vs. the preflight baselines.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai/apps/api
bunx tsc --noEmit > /private/tmp/tsc-api-after.txt 2>&1 || true
diff /private/tmp/tsc-api-baseline.txt /private/tmp/tsc-api-after.txt
# expect: no diff (or only line-number shifts in pre-existing errors)

cd /Users/macbookpro/development/better-than-zowy-ai/packages/db
bunx tsc --noEmit > /private/tmp/tsc-db-after.txt 2>&1 || true
diff /private/tmp/tsc-db-baseline.txt /private/tmp/tsc-db-after.txt
# expect: no diff
```

- [ ] **Step 3: Lint all touched files.**

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bunx biome check \
  apps/api/src/modules/billing/index.ts \
  apps/api/src/modules/billing/click.ts \
  apps/api/src/modules/billing/payme.ts \
  apps/api/src/services/billing.ts \
  apps/api/tests/billing.test.ts \
  apps/api/tests/checkout-sessions.test.ts \
  packages/db/src/schema/billing.ts
# expect: "Checked 7 files ... No fixes needed." (exit 0)
```

- [ ] **Step 4: Manual end-to-end spot check of the security fix (attacker simulation).**

```bash
# Forged Payme CreateTransaction for a random workspace WITH the real key —
# must be rejected with -31050 now:
python3 - <<'EOF'
import base64, json, urllib.request, uuid
auth = "Basic " + base64.b64encode(b"Paycom:test_payme_key").decode()
body = json.dumps({"jsonrpc": "2.0", "id": "atk", "method": "CreateTransaction",
  "params": {"id": "ATK-1", "time": 1, "amount": 79000000,
             "account": {"plan": "pro", "workspace": str(uuid.uuid4())}}}).encode()
req = urllib.request.Request("http://localhost:3011/billing/payme/", data=body,
  headers={"Content-Type": "application/json", "authorization": auth})
print(urllib.request.urlopen(req).read().decode())
EOF
# expect output containing: "error":{"code":-31050,"message":"Order not found."
```

- [ ] **Step 5: Wrap up.** Confirm `git log --oneline main..HEAD` shows the 6 commits from Tasks 1–6, working tree clean (`git status`). Stop the background server (`pkill -f "bun run src/index.ts"`). Do NOT merge or push — leave the branch for human review.

---

## Self-review checklist (executor: verify before declaring done)

- Finding 1 (payme.ts:111 unvalidated workspaceId): fixed by Tasks 1, 2, 4 — session gate on `CheckPerformTransaction` + `CreateTransaction`, covered by two negative tests and the attacker simulation in Task 7 Step 4.
- Finding 2 (click.ts:43 unvalidated workspaceId): fixed by Tasks 1, 2, 3 — session gate on `prepare`, covered by no-session and forged-workspace tests.
- Finding 3 (click.ts:88 comment vs. `error` field): resolved by decision §2 and Task 5 — comment rewritten, `clickError` semantics documented, action validation added, response codes aligned with the official SHOP-API table.
- Finding 4 (click.ts:94–95 swallowed errors): fixed by Task 5 — try/catch with `console.error` + `-7` response; cancel covered by the `-9` cancel test.
- Finding 5 (duplicated `plan`): resolved by decision §4 and Task 6 — subscriptions is source of truth, `workspaces.plan` synced in the same `db.transaction`; covered end-to-end (webhook) and by direct call.
- All test counts stated per task: billing.test.ts grows 5 → 7 → 9 → 11 → 12; checkout-sessions.test.ts is 4.
- Server restarted after every `apps/api/src` change; migration generated only via `bun run db:generate`.
