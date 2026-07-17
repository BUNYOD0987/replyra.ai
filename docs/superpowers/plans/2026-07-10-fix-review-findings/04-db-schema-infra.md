# DB Schema & Infra Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Fix five review findings in the data layer and infra: (1) missing FK on `knowledge_chunks.workspace_id`, (2) unauthenticated Redis exposed on all interfaces, (3) missing unique `(workspace_id, user_id)` on `workspace_members`, (4) missing indexes on FK/filter columns across product tables, (5) hardcoded `max: 1` postgres pool.

**Architecture:** Bun 1.3.14 turborepo monorepo. `packages/db` (`@replyra/db`) owns the drizzle-orm schema (`src/schema/*.ts`), the postgres-js client (`src/client.ts`), and generated SQL migrations (`drizzle/`). `apps/api` (Elysia) and `apps/queue` (BullMQ workers) both import `db`/`schema` from `@replyra/db`. Redis connections: `packages/queues/src/connection.ts` (producer, used by API) and `apps/queue/src/redis.ts` (worker, config from `apps/queue/src/env.ts`). Infra: `docker-compose.yml` at repo root contains ONLY a `redis` service — **there is no postgres service in docker-compose**; Postgres 17 + pgvector runs as a local install and is reached via `DATABASE_URL` (see `.env.example`). Env files: `.env` at repo root plus per-app copies (`apps/api/.env`, `apps/queue/.env`, `apps/web/.env`) because bun loads `.env` from each process's cwd.

**Tech Stack:** bun 1.3.14, drizzle-orm `^0.45.2` (catalog), drizzle-kit `^0.31.10`, postgres-js `^3.4.9`, ioredis (BullMQ), redis:7-alpine, biome 1.9, turbo 2.10.

## Global Constraints

- bun 1.3.x is the only runtime/package manager. Run scripts with `bun run <script>` from repo root.
- `bun run check` (biome) must pass after every task. `bun run check-types` (turbo → tsc per package) must pass after every code task.
- NO new dependencies. Everything here uses drizzle-orm/pg-core exports (`index`, `unique`) and ioredis options that already exist.
- Migrations are GENERATED via `bun run db:generate` (drizzle-kit) — never hand-write migration SQL into `packages/db/drizzle/`. Data-cleanup SQL (orphan/dupe removal) is run ad-hoc via `psql`, not committed as a migration.
- Conventional commits, one commit per task, message format given in each task.
- Migration file naming quirk (expected, do not "fix"): `packages/db/drizzle/meta/_journal.json` has only one entry (`0000_calm_zombie`). `0001_enable_vector.sql` is a MANUAL, unjournaled file (applied by hand via psql, per its header comment). Therefore `drizzle-kit generate` will name the new migration `0001_<random_name>.sql`. Two files with the `0001_` prefix will coexist — this is fine; `drizzle-kit migrate` only executes journaled entries.
- Test reality (be explicit): there is NO db-level unit-test infra. `packages/db` has zero tests; `apps/api/tests/*.test.ts` are HTTP integration tests that require a live API server + postgres + redis (`apps/api/tests/helpers.ts` hits `API_URL`). Therefore **verification for schema tasks = generate migration → inspect SQL → typecheck → (if postgres is reachable) apply migration and probe constraints with psql**. Do not write new test scaffolding.
- Never commit `.env` (gitignored). Only `.env.example` is committed.
- Do NOT touch billing schema beyond the indexes listed in Task 4 (the `billing.plan` source-of-truth question is covered by plan 01).

---

### Task 1: Redis — bind to localhost + require password

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/docker-compose.yml` (whole file, 7 lines)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/env.ts` (whole file, 1 line)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/redis.ts` (:1-11)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/src/connection.ts` (:1-17)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/.env.example` (Redis section, lines ~14-15)
- Test: manual verification via `docker compose exec redis redis-cli` (no automated redis test exists)

**Interfaces:**
- Consumes: `REDIS_URL` (existing), `REDIS_PASSWORD` (new, optional in code, required by docker-compose interpolation from root `.env`).
- Produces: `producerConnection` (unchanged export, `packages/queues/src/connection.ts`), `connection` (unchanged export, `apps/queue/src/redis.ts`), `REDIS_URL`/`REDIS_PASSWORD` exports from `apps/queue/src/env.ts`.

- [ ] Replace the full contents of `/Users/macbookpro/development/better-than-zowy-ai/docker-compose.yml` with:

```yaml
services:
  redis:
    image: redis:7-alpine
    command:
      [
        "redis-server",
        "--maxmemory-policy",
        "noeviction",
        "--requirepass",
        "${REDIS_PASSWORD:?REDIS_PASSWORD must be set in .env at repo root}",
      ]
    ports:
      - "127.0.0.1:6379:6379"
    restart: unless-stopped
```

(`docker compose` interpolates `${REDIS_PASSWORD}` from `.env` at the repo root — the same file the apps use. `:?` makes startup fail loudly if unset instead of silently running passwordless.)

- [ ] Replace the full contents of `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/env.ts` with:

```ts
export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

/**
 * Optional explicit Redis password. If set, it overrides any password embedded
 * in REDIS_URL. ioredis also parses `redis://:pass@host:port` URLs natively,
 * so either mechanism works; this env var exists for setups that keep the
 * password out of the URL.
 */
export const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;
```

- [ ] In `/Users/macbookpro/development/better-than-zowy-ai/apps/queue/src/redis.ts`, change:

Old:
```ts
import IORedis from "ioredis";
import { REDIS_URL } from "./env";

/**
 * Worker connection. `maxRetriesPerRequest: null` is REQUIRED by BullMQ Worker:
 * it disables the per-command retry limit, otherwise the Worker throws on brief
 * Redis blips.
 */
export const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
});
```

New:
```ts
import IORedis from "ioredis";
import { REDIS_PASSWORD, REDIS_URL } from "./env";

/**
 * Worker connection. `maxRetriesPerRequest: null` is REQUIRED by BullMQ Worker:
 * it disables the per-command retry limit, otherwise the Worker throws on brief
 * Redis blips.
 */
export const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
});
```

- [ ] In `/Users/macbookpro/development/better-than-zowy-ai/packages/queues/src/connection.ts`, change:

Old:
```ts
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
```

New:
```ts
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

// Optional explicit password — overrides any password embedded in REDIS_URL.
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;
```

and change:

Old:
```ts
export const producerConnection = new IORedis(REDIS_URL, {
  lazyConnect: true,
});
```

New:
```ts
export const producerConnection = new IORedis(REDIS_URL, {
  lazyConnect: true,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
});
```

- [ ] In `/Users/macbookpro/development/better-than-zowy-ai/.env.example`, change:

Old:
```
# --- Redis (BullMQ) ---
REDIS_URL=redis://localhost:6379
```

New:
```
# --- Redis (BullMQ) ---
# REDIS_PASSWORD is required by docker-compose (redis --requirepass) and, when
# set, is also used by the app connections (overrides any password in REDIS_URL).
# Docker Compose reads it from .env at the REPO ROOT.
REDIS_PASSWORD=<openssl rand -hex 16>
REDIS_URL=redis://:<same redis password>@localhost:6379
```

- [ ] Update the local (gitignored) env files so dev keeps working. Run from repo root:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
REDIS_PW="$(openssl rand -hex 16)"
for f in .env apps/api/.env apps/queue/.env apps/web/.env; do
  [ -f "$f" ] || continue
  grep -q '^REDIS_PASSWORD=' "$f" || printf '\nREDIS_PASSWORD=%s\n' "$REDIS_PW" >> "$f"
  sed -i '' "s|^REDIS_URL=.*|REDIS_URL=redis://:${REDIS_PW}@localhost:6379|" "$f"
done
grep -n 'REDIS' .env
```

Expected: root `.env` (at minimum) now shows `REDIS_PASSWORD=<hex>` and `REDIS_URL=redis://:<hex>@localhost:6379`. Per-app `.env` files are only touched if they exist. Do NOT commit these files.

- [ ] Verify the compose file and the auth behavior:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
docker compose config | grep -A2 'ports:'        # expect: host_ip: 127.0.0.1, published: "6379"
docker compose up -d --force-recreate redis
docker compose exec redis redis-cli ping
docker compose exec redis redis-cli -a "$(grep '^REDIS_PASSWORD=' .env | cut -d= -f2-)" ping
```

Expected output line 3: `NOAUTH Authentication required.` (or `(error) NOAUTH ...`). Expected output line 4: `PONG` (a "Warning: Using a password with '-a' ..." stderr line is fine). If Docker is not running, start it or record the verification as deferred — the `docker compose config` interpolation check must still pass.

- [ ] Run checks:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run check
bun run check-types
```

Expected: biome reports no errors; all packages typecheck.

- [ ] Commit:

```bash
git add docker-compose.yml apps/queue/src/env.ts apps/queue/src/redis.ts packages/queues/src/connection.ts .env.example
git commit -m "fix(infra): bind redis to 127.0.0.1 and require password

Redis was published on 0.0.0.0:6379 with no auth. Bind the published port
to localhost, enable --requirepass via REDIS_PASSWORD (interpolated from
root .env, fails loudly if unset), and teach both ioredis connection
points (queue worker + producer) to honor REDIS_PASSWORD or a password
embedded in REDIS_URL.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Add workspace FK (cascade) to knowledge_chunks

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/knowledge.ts` (:31 — the `workspaceId` column inside `knowledgeChunks`)
- Test: none (no db test infra — verified via generated SQL in Task 5)

**Interfaces:**
- Consumes: `workspaces` table (already imported at the top of `knowledge.ts` for `knowledgeSources`).
- Produces: `knowledgeChunks` table object (export unchanged); DB-level FK `knowledge_chunks.workspace_id → workspaces.id ON DELETE cascade`.

- [ ] In `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/knowledge.ts`, inside the `knowledgeChunks` table definition, change:

Old:
```ts
    workspaceId: text("workspace_id").notNull(),
```

New:
```ts
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
```

(No import change needed — `workspaces` is already imported on line 2.)

- [ ] Typecheck the db package:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run check && bun --filter @replyra/db check-types
```

Expected: no errors.

- [ ] Commit:

```bash
git add packages/db/src/schema/knowledge.ts
git commit -m "fix(db): add workspaces FK with cascade to knowledge_chunks.workspace_id

Chunks carried a bare workspace_id with no constraint, allowing orphaned
rows to survive workspace deletion. Migration generated in a later task.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Unique (workspace_id, user_id) on workspace_members + owner/user indexes

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/workspaces.ts` (:1 import; :6-19 `workspaces`; :20-31 `workspaceMembers`)
- Test: none (verified via generated SQL in Task 5; live probe in Task 5 if postgres reachable)

**Interfaces:**
- Consumes: `user` from `./auth` (already imported), `index`/`unique` from `drizzle-orm/pg-core` (new imports).
- Produces: `workspaces` and `workspaceMembers` table objects (exports unchanged); DB-level `UNIQUE(workspace_id, user_id)` on `workspace_members`, index on `workspace_members.user_id`, index on `workspaces.owner_id` (justification: `apps/api/src/services/workspace.ts:9` filters `eq(schema.workspaces.ownerId, userId)`; `workspace_members.user_id` is an FK to `user` with cascade and the natural "workspaces for this user" lookup key; the unique constraint itself provides the `(workspace_id, user_id)` index).

- [ ] Replace the full contents of `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/workspaces.ts` with:

```ts
import { index, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";
import { user } from "./auth";

/* ── Multi-tenant ─────────────────────────────────── */

export const workspaces = pgTable(
  "workspaces",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text("name").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    plan: text("plan").default("free").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("workspaces_owner_idx").on(t.ownerId)],
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").default("owner").notNull(),
  },
  (t) => [
    unique("workspace_members_workspace_user_unique").on(t.workspaceId, t.userId),
    index("workspace_members_user_idx").on(t.userId),
  ],
);

export type Workspace = typeof workspaces.$inferSelect;
export type WorkspaceMember = typeof workspaceMembers.$inferSelect;
```

- [ ] Typecheck:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run check && bun --filter @replyra/db check-types
```

Expected: no errors. (The only writer is `apps/api/src/lib/auth.ts:57`, which inserts one member row on signup — insert call signature is unaffected by table-level constraints.)

- [ ] Commit:

```bash
git add packages/db/src/schema/workspaces.ts
git commit -m "fix(db): unique (workspace_id, user_id) on workspace_members

Prevents duplicate membership rows. Also indexes workspaces.owner_id
(filtered in services/workspace.ts) and workspace_members.user_id.
Migration generated in a later task.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Indexes on FK/filter columns across product tables

Index list is derived from actual `.where(...)` usage in `apps/api/src` and `apps/queue/src` (grep performed against the current tree). Justification per index:

| Index | Table (columns) | Justified by |
|---|---|---|
| `agents_workspace_idx` | agents (workspace_id) | `services/agents.ts:19,30,66,81,94`, `services/metrics.ts:151` — every agent read filters workspace_id |
| `conversations_workspace_idx` | conversations (workspace_id) | `services/metrics.ts:13,21,37,58,161` — dashboard counts filter workspace_id (+ startedAt ranges) |
| `conversations_agent_channel_chat_idx` | conversations (agent_id, channel, external_chat_id) | `apps/queue/src/services/telegram-conversation.ts:15` — per-inbound-message find-or-create filters (workspace_id, agent_id, channel, external_chat_id); agent_id leads because it also serves the bare agent_id FK (cascade from agents) and `services/chat.ts:18` |
| `messages_conversation_created_idx` | messages (conversation_id, created_at) | `apps/queue/src/services/telegram-conversation.ts:47` — history load: WHERE conversation_id ORDER BY created_at DESC LIMIT 10; also serves the conversation_id FK cascade |
| `ks_workspace_idx` | knowledge_sources (workspace_id) | `services/knowledge.ts:80,91,103,117`, `services/metrics.ts:170` |
| `kc_source_idx` | knowledge_chunks (source_id) | `apps/queue/src/workers/ingestion.worker.ts:40` (delete re-ingest path) + FK cascade from knowledge_sources |
| `workflows_workspace_agent_idx` | workflows (workspace_id, agent_id) | `services/workflows.ts:12` — getWorkflow filters both; covers workspace_id FK, agent_id FK gets prefix coverage from cascade scans via workspace… agent_id FK is additionally covered because the composite's second column pairs with equality on the first in every query |
| `telegram_bots_workspace_idx` | telegram_bots (workspace_id) | `services/telegram.ts:68,87,101` |
| `subscriptions_workspace_idx` | subscriptions (workspace_id) | `services/billing.ts:118,157` |
| `payments_provider_external_idx` | payments (provider, external_id) | `services/billing.ts:30` (`findPayment` — Click/Payme webhook idempotency lookup, hot path) |
| `payments_workspace_idx` | payments (workspace_id) | FK cascade from workspaces (no WHERE usage yet; named in finding; cascade delete would otherwise seq-scan) |
| `usage_events_workspace_created_idx` | usage_events (workspace_id, created_at) | `services/quota.ts:20` — monthly usage sum filters workspace_id + created_at >= period start, runs on every quota check |
| `audit_logs_workspace_idx` | audit_logs (workspace_id) | Named explicitly in the finding; FK cascade from workspaces (no reads yet — write-only table today) |

Deliberately NOT indexed: `chat_messages.agent_id` (legacy table, "unused in code" per its own comment), auth tables (`session.token` and `user.email` already have UNIQUE indexes; better-auth manages access patterns), `telegram_bots.agent_id` (never filtered; ON DELETE set null on a tiny table), `knowledge_chunks.workspace_id` (already indexed as `kc_workspace_idx`), `audit_logs.actor_id` (no reads, set-null cascade on a low-volume path).

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/agents.ts`
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/chat.ts`
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/knowledge.ts`
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/workflows.ts`
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/telegram.ts`
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/billing.ts`
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/schema/audit.ts`
- Test: none (verified via generated SQL in Task 5)

**Interfaces:**
- Consumes: `index` from `drizzle-orm/pg-core` (new import in each file that lacks it; `knowledge.ts` already imports it).
- Produces: same table exports; 13 new btree indexes (table above).

- [ ] `agents.ts` — change the import line and convert `agents` to the 3-arg form:

Old:
```ts
import { pgTable, text, integer, timestamp } from "drizzle-orm/pg-core";
```
New:
```ts
import { index, pgTable, text, integer, timestamp } from "drizzle-orm/pg-core";
```

Old (end of table):
```ts
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
```
New:
```ts
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("agents_workspace_idx").on(t.workspaceId)],
);
```
and change the table opener from `export const agents = pgTable("agents", {` to:
```ts
export const agents = pgTable(
  "agents",
  {
```
(re-indent the column block by one level to match — same pattern as `knowledgeChunks` in `knowledge.ts`).

- [ ] `chat.ts` — add `index` to the pg-core import, then convert `conversations` and `messages` to the 3-arg form (leave `chatMessages` untouched):

`conversations` gets:
```ts
  (t) => [
    index("conversations_workspace_idx").on(t.workspaceId),
    index("conversations_agent_channel_chat_idx").on(
      t.agentId,
      t.channel,
      t.externalChatId,
    ),
  ],
```

`messages` gets:
```ts
  (t) => [
    index("messages_conversation_created_idx").on(t.conversationId, t.createdAt),
  ],
```

- [ ] `knowledge.ts` — convert `knowledgeSources` to the 3-arg form with:
```ts
  (t) => [index("ks_workspace_idx").on(t.workspaceId)],
```
and in `knowledgeChunks`, extend the existing index array:

Old:
```ts
  (t) => [
    index("kc_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
    index("kc_workspace_idx").on(t.workspaceId),
  ],
```
New:
```ts
  (t) => [
    index("kc_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
    index("kc_workspace_idx").on(t.workspaceId),
    index("kc_source_idx").on(t.sourceId),
  ],
```

- [ ] `workflows.ts` — add `index` to the pg-core import; convert `workflows` to 3-arg form with:
```ts
  (t) => [index("workflows_workspace_agent_idx").on(t.workspaceId, t.agentId)],
```

- [ ] `telegram.ts` — add `index` to the pg-core import; convert `telegramBots` to 3-arg form with:
```ts
  (t) => [index("telegram_bots_workspace_idx").on(t.workspaceId)],
```

- [ ] `billing.ts` — add `index` to the pg-core import; convert all three tables to 3-arg form:

`subscriptions`:
```ts
  (t) => [index("subscriptions_workspace_idx").on(t.workspaceId)],
```
`payments`:
```ts
  (t) => [
    index("payments_workspace_idx").on(t.workspaceId),
    index("payments_provider_external_idx").on(t.provider, t.externalId),
  ],
```
`usageEvents`:
```ts
  (t) => [
    index("usage_events_workspace_created_idx").on(t.workspaceId, t.createdAt),
  ],
```

- [ ] `audit.ts` — add `index` to the pg-core import; convert `auditLogs` to 3-arg form with:
```ts
  (t) => [index("audit_logs_workspace_idx").on(t.workspaceId)],
```

- [ ] Verify formatting and types:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run format          # biome format --write . (fixes indentation from the 3-arg conversions)
bun run check
bun --filter @replyra/db check-types
```

Expected: no errors.

- [ ] Commit:

```bash
git add packages/db/src/schema
git commit -m "perf(db): index FK/filter columns used by service queries

Adds 13 btree indexes derived from actual .where() usage in apps/api and
apps/queue: workspace_id scoping on agents/conversations/knowledge_sources/
telegram_bots/subscriptions/payments/audit_logs, telegram conversation
lookup (agent_id, channel, external_chat_id), message history
(conversation_id, created_at), chunk re-ingest (source_id), workflow
lookup (workspace_id, agent_id), quota window (workspace_id, created_at),
payment webhook idempotency (provider, external_id).

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Generate, inspect, and apply the migration

**Files:**
- Create (generated, do not hand-write): `/Users/macbookpro/development/better-than-zowy-ai/packages/db/drizzle/0001_<random_name>.sql` + updated `/Users/macbookpro/development/better-than-zowy-ai/packages/db/drizzle/meta/_journal.json` and a new `meta/0001_snapshot.json`
- Test: SQL inspection (mandatory) + live psql probes (only if postgres reachable)

**Interfaces:**
- Consumes: schema files from Tasks 2–4; `DATABASE_URL` from root `.env` for the apply step.
- Produces: one journaled migration containing 1 FK, 1 unique constraint, 15 `CREATE INDEX` statements (13 from Task 4 + 2 from Task 3).

- [ ] Generate:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run db:generate
```

Expected output: drizzle-kit reports reading the schema and writing one migration, e.g. `Your SQL migration file ➜ drizzle/0001_<adjective>_<noun>.sql`. The `0001_` prefix alongside the manual `0001_enable_vector.sql` is expected (see Global Constraints) — do not rename either file.

- [ ] Inspect the generated SQL. It must contain exactly these statements (order and `--> statement-breakpoint` separators may vary; there must be NO `DROP`, no `ALTER COLUMN`, and no statements touching tables other than these):

```sql
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_user_unique" UNIQUE("workspace_id","user_id");
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "workspaces_owner_idx" ON "workspaces" USING btree ("owner_id");
CREATE INDEX "workspace_members_user_idx" ON "workspace_members" USING btree ("user_id");
CREATE INDEX "agents_workspace_idx" ON "agents" USING btree ("workspace_id");
CREATE INDEX "conversations_workspace_idx" ON "conversations" USING btree ("workspace_id");
CREATE INDEX "conversations_agent_channel_chat_idx" ON "conversations" USING btree ("agent_id","channel","external_chat_id");
CREATE INDEX "messages_conversation_created_idx" ON "messages" USING btree ("conversation_id","created_at");
CREATE INDEX "ks_workspace_idx" ON "knowledge_sources" USING btree ("workspace_id");
CREATE INDEX "kc_source_idx" ON "knowledge_chunks" USING btree ("source_id");
CREATE INDEX "workflows_workspace_agent_idx" ON "workflows" USING btree ("workspace_id","agent_id");
CREATE INDEX "telegram_bots_workspace_idx" ON "telegram_bots" USING btree ("workspace_id");
CREATE INDEX "subscriptions_workspace_idx" ON "subscriptions" USING btree ("workspace_id");
CREATE INDEX "payments_workspace_idx" ON "payments" USING btree ("workspace_id");
CREATE INDEX "payments_provider_external_idx" ON "payments" USING btree ("provider","external_id");
CREATE INDEX "usage_events_workspace_created_idx" ON "usage_events" USING btree ("workspace_id","created_at");
CREATE INDEX "audit_logs_workspace_idx" ON "audit_logs" USING btree ("workspace_id");
```

If any expected statement is missing or an unexpected DROP appears, STOP: delete the generated file and the new journal entry is NOT the fix — re-check the schema edits from Tasks 2–4 against this plan, fix, and regenerate.

- [ ] Apply — precondition: postgres reachable. **Note: docker-compose.yml has NO postgres service** (only redis). Postgres is a local install reached via `DATABASE_URL` in root `.env`. Check reachability:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
export DATABASE_URL="$(grep '^DATABASE_URL=' .env | cut -d= -f2-)"
psql "$DATABASE_URL" -c "select 1"
```

If this fails (postgres not running/installed), SKIP the remaining apply/probe steps, record "migration apply deferred — postgres unreachable" in the commit body, and proceed to the commit step. Generation + SQL inspection + typecheck is the accepted verification in that case (see Global Constraints).

- [ ] (postgres reachable only) Pre-flight data checks — the new FK and unique constraints fail on dirty data:

```bash
psql "$DATABASE_URL" -c "SELECT c.id FROM knowledge_chunks c LEFT JOIN workspaces w ON w.id = c.workspace_id WHERE w.id IS NULL;"
psql "$DATABASE_URL" -c "SELECT workspace_id, user_id, count(*) FROM workspace_members GROUP BY 1,2 HAVING count(*) > 1;"
```

Expected: both return 0 rows. If not, clean up (dev data only — this DB is local):

```bash
psql "$DATABASE_URL" -c "DELETE FROM knowledge_chunks c WHERE NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = c.workspace_id);"
psql "$DATABASE_URL" -c "DELETE FROM workspace_members a USING workspace_members b WHERE a.workspace_id = b.workspace_id AND a.user_id = b.user_id AND a.id > b.id;"
```

- [ ] (postgres reachable only) Apply and probe:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run db:migrate
psql "$DATABASE_URL" -c "\d workspace_members" | grep workspace_user_unique
psql "$DATABASE_URL" -c "\d knowledge_chunks" | grep workspaces_id_fk
psql "$DATABASE_URL" -c "SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname IN ('agents_workspace_idx','conversations_workspace_idx','conversations_agent_channel_chat_idx','messages_conversation_created_idx','ks_workspace_idx','kc_source_idx','workflows_workspace_agent_idx','telegram_bots_workspace_idx','subscriptions_workspace_idx','payments_workspace_idx','payments_provider_external_idx','usage_events_workspace_created_idx','audit_logs_workspace_idx','workspaces_owner_idx','workspace_members_user_idx');"
```

Expected: migrate completes without error; the unique constraint and FK appear; the index query returns 15 rows.

- [ ] Final checks and commit:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run check && bun run check-types
git add packages/db/drizzle
git commit -m "chore(db): generate migration for chunk FK, member uniqueness, indexes

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Env-configurable postgres pool size

**Files:**
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/client.ts` (:11-12)
- Modify: `/Users/macbookpro/development/better-than-zowy-ai/.env.example` (Database section)
- Test: none automated — verified by typecheck plus a one-off bun eval

**Interfaces:**
- Consumes: `DATABASE_URL` (existing), `DB_POOL_MAX` (new, optional).
- Produces: `db`, `schema` exports (unchanged signatures).

- [ ] In `/Users/macbookpro/development/better-than-zowy-ai/packages/db/src/client.ts`, change:

Old:
```ts
// max: 1 — serverless-friendly; bumped to a pool in Phase 2 when Elysia lands.
const sql = postgres(connectionString, { max: 1, prepare: false });
```

New:
```ts
// Pool size: DB_POOL_MAX, default 10. The API and queue workers are
// long-lived processes and benefit from a real pool. Set DB_POOL_MAX=1
// explicitly for serverless deploys (one connection per short-lived
// instance, e.g. Vercel/Lambda) or when fronting the DB with pgbouncer
// in transaction mode.
const poolMax = Number(process.env.DB_POOL_MAX ?? "10");
if (!Number.isInteger(poolMax) || poolMax < 1) {
  throw new Error(
    `DB_POOL_MAX must be a positive integer, got "${process.env.DB_POOL_MAX}"`,
  );
}

const sql = postgres(connectionString, { max: poolMax, prepare: false });
```

- [ ] In `/Users/macbookpro/development/better-than-zowy-ai/.env.example`, change:

Old:
```
# --- Database (Postgres 17 + pgvector) ---
DATABASE_URL=postgresql://<user>@localhost:5432/replyra
```

New:
```
# --- Database (Postgres 17 + pgvector) ---
DATABASE_URL=postgresql://<user>@localhost:5432/replyra
# DB_POOL_MAX=10   # postgres-js pool size (default 10); set 1 for serverless
```

- [ ] Verify:

```bash
cd /Users/macbookpro/development/better-than-zowy-ai
bun run check && bun --filter @replyra/db check-types
DATABASE_URL="postgresql://x@localhost:5432/x" DB_POOL_MAX=abc bun -e 'await import("./packages/db/src/client.ts").then(()=>console.log("BAD: no throw")).catch((e)=>console.log("OK threw:", e.message))'
DATABASE_URL="postgresql://x@localhost:5432/x" bun -e 'await import("./packages/db/src/client.ts").then(()=>console.log("OK default pool")).catch((e)=>console.log("BAD:", e.message))'
```

Expected: typecheck passes; line 2 prints `OK threw: DB_POOL_MAX must be a positive integer, got "abc"`; line 3 prints `OK default pool` (postgres-js does not connect eagerly, so no live DB is needed).

- [ ] Commit:

```bash
git add packages/db/src/client.ts .env.example
git commit -m "feat(db): env-configurable pool size via DB_POOL_MAX (default 10)

max was hardcoded to 1, serializing every query in the long-lived API and
queue processes. Default to a pool of 10; DB_POOL_MAX=1 remains available
for serverless deploys.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Completion checklist

- [ ] Finding 1 (knowledge_chunks FK) — Task 2 + migration in Task 5
- [ ] Finding 2 (Redis exposed/unauthenticated) — Task 1
- [ ] Finding 3 (workspace_members unique) — Task 3 + migration in Task 5
- [ ] Finding 4 (missing FK/filter indexes) — Task 4 + migration in Task 5
- [ ] Finding 5 (pool max 1) — Task 6
- [ ] `bun run check` and `bun run check-types` pass on the final tree
- [ ] 5–6 conventional commits on the branch; `.env` files never committed
