# Fix Review Findings — Master Plan (INDEX)

> **For agentic workers:** This is the entry point. Execute the five plan files below **strictly in order, one at a time, never in parallel**. For each plan file use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Do not ask the user questions — every decision has already been made inside the plan files ("Decisions already made" sections). If a step's expected output does not match reality, re-read the actual file, adapt the edit to the current content while preserving the step's intent, and continue.

**Goal:** Fix all 24 findings from the 2026-07-10 whole-project code review (10 critical bugs, 11 risks, 3 resolved questions) across billing webhooks, queue idempotency, web app, DB schema/infra, and AI chunking.

**Context:** Bun 1.3.14 monorepo (turbo). Apps: `apps/api` (ElysiaJS, port **3011**), `apps/web` (Next.js App Router + next-intl), `apps/queue` (BullMQ workers). Packages: `@replyra/db` (drizzle + postgres.js), `@replyra/queues` (BullMQ + ioredis), `@replyra/ai`, `@replyra/shared`.

## Execution order (mandatory)

| # | Plan file | Scope | Tasks | Why this position |
|---|-----------|-------|-------|-------------------|
| 1 | `01-billing-webhooks.md` | Payme/Click webhook hardening, checkout_sessions table, plan source-of-truth | 7 | Highest severity (payment security). Generates a drizzle migration. |
| 2 | `02-queue-idempotency.md` | Worker idempotency (no double-billing/double-messages), Redis lifecycle, transactions | 6 | Second severity (billing correctness). Generates a drizzle migration — must run after plan 01's migration exists. |
| 3 | `04-db-schema-infra.md` | FK constraints, unique constraints, FK indexes, Redis auth, pool config | 6 | Generates a drizzle migration — must run after 01 and 02 so migration numbering stays sequential. Also touches `packages/queues/src/connection.ts`, which plan 02 modifies first. |
| 4 | `03-web-fixes.md` | Middleware wiring, login redirect, temperature bug, port unification, error handling | 6 | Independent of DB migrations; runs after backend is consistent. |
| 5 | `05-ai-chunking-and-api-misc.md` | chunkText overlap bugs, telegram deleteWebhook error logging | 3 | Fully independent; last. |

**Why sequential, not parallel:** plans 01, 02, and 04 each run `bun run db:generate` (migration file numbering conflicts if interleaved); plans 02 and 04 both edit `packages/queues/src/connection.ts`; plans 01 and 02 both edit files under `packages/db/src/schema/`.

## Global constraints (apply to every plan)

- **Branch:** create `fix/review-findings` off `main` before starting; all commits go there. Conventional commit per task (each plan specifies messages).
- **Bun only:** `bun` / `bunx`, never npm/npx/node.
- **Lint:** run `biome lint .` — must pass. Do **not** gate on `biome check .` (repo baseline fails formatting checks that predate this work; do not reformat unrelated files).
- **Types:** `bun run check-types` must pass after each plan completes.
- **Tests:** never run bare `bun test` from the repo root — `apps/api/tests/*` are integration tests that require the API server running on port 3011. Each plan step specifies the exact scoped test command; use those.
- **Migrations:** always generated via `bun run db:generate`, never hand-written. Migration prefixes are assigned at generation time — the numbers in plan text are illustrative; trust the generator.
- **No new dependencies** unless a plan explicitly lists one.
- **Verified repo facts** (do not "fix" these back): real API port is **3011** (the `3002` fallbacks were the bug); docker-compose has **no postgres service** — Postgres is a local install reached via `DATABASE_URL`; there is no toast library in `apps/web` (inline error banners are the pattern); no structured logger in `apps/api` (tagged `console.error` like `[payme]` is the pattern).

## Prerequisites (check once before plan 1)

1. `git status` clean on `main`; create working branch: `git checkout -b fix/review-findings`.
2. Redis for queue tests: `docker compose up -d redis` (from repo root).
3. Postgres reachable: `psql "$DATABASE_URL" -c 'select 1'` (see `packages/db/.env` / repo `.env` for the URL). If unreachable, migration-apply steps have documented deferred-apply fallbacks inside plans 01/02/04 — follow them, do not stop.
4. For `apps/api` integration tests: start the API per plan instructions (`bun run dev` filtered to api, or the command the plan step gives). No watch mode — restart the server after edits, as the plans instruct.

## Completion checklist (after plan 5)

- [ ] All tasks in all five plan files checked off.
- [ ] `biome lint .` passes.
- [ ] `bun run check-types` passes.
- [ ] Scoped test suites from each plan pass (billing, queue, web unit, ai chunk, telegram).
- [ ] `bun run build` succeeds for `apps/web`.
- [ ] Every commit is conventional and scoped to one task.
- [ ] Do NOT merge to `main` or push without explicit user instruction — stop after the checklist and report results.

## Finding → plan traceability

| Finding (file:line) | Severity | Plan |
|---|---|---|
| payme.ts:111 unvalidated workspaceId | 🔴 | 01 |
| click.ts:43 unvalidated workspaceId | 🔴 | 01 |
| click.ts:88 "status 2 = paid" comment | ❓ resolved | 01 |
| click.ts:94-95 swallowed transitionPayment error | 🟡 | 01 |
| billing.ts:13 plan duplication source-of-truth | ❓ resolved | 01 |
| telegram-inbound.worker.ts:39 no idempotency (double-billing) | 🔴 | 02 |
| telegram-outbound.worker.ts:27 duplicate sends | 🟡 | 02 |
| queue/index.ts:11 shared Redis connection | 🟡 resolved (safe, documented) | 02 |
| queue/index.ts:35 producer connection leak | 🟡 | 02 |
| telegram-conversation.ts:74 missing transaction | 🟡 | 02 |
| ingestion.worker.ts:42 embeddings length check | ❓ resolved | 02 |
| knowledge.ts:31 missing FK | 🔴 | 04 |
| docker-compose.yml:6 exposed unauthenticated Redis | 🔴 | 04 |
| workspaces.ts:20 missing unique (workspaceId,userId) | 🟡 | 04 |
| missing FK indexes (19+ columns) | 🟡 | 04 |
| client.ts:12 pool max:1 | 🟡 | 04 |
| proxy.ts dead middleware | 🔴 | 03 |
| LoginForm.tsx:31 ignored ?next= | 🔴 | 03 |
| AgentForm.tsx:52 temperature Math.round | 🔴 | 03 |
| api.ts:9 port mismatch | 🔴 | 03 |
| AppSidebar.tsx:79 signOut no try-catch | 🟡 | 03 |
| KnowledgeManager/BillingManager silent catch + login-redirect-on-500 | 🟡 | 03 |
| chunk.ts:28 negative slice loses content | 🔴 | 05 |
| chunk.ts:40 overlap duplicates chunk | 🟡 | 05 |
| telegram.ts:96 swallowed deleteWebhook error | 🟡 | 05 |
