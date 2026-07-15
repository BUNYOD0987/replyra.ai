# shadcn Foundation + Dashboard Rebuild — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the "AI slop" dashboard with a shadcn-based, on-brand, real-data dashboard (KPIs + sparklines + trend chart + real activity), on a reusable shadcn foundation.

**Architecture:** Install shadcn/ui (Base UI primitives) on Tailwind v4, bridge the existing "Digital Silk Road" palette into shadcn semantic tokens (dark-only). Add a workspace-scoped `GET /metrics/overview` Elysia endpoint backed by drizzle queries. The dashboard RSC fetches it via Eden Treaty and renders shadcn cards + Recharts client components.

**Tech Stack:** Next 16 (App Router, RSC), React 19.2, Tailwind v4 (CSS-first `@theme`), shadcn/ui + Base UI, Recharts, Elysia + Eden Treaty, drizzle-orm (postgres-js), Bun test.

## Global Constraints

- Package manager: **bun** (`bun add`, `bun --filter`). Never npm/yarn/pnpm.
- Dark theme only — app is `color-scheme: dark`, no light mode. Map only dark token values.
- Keep brand palette (gold `#f2c661` primary, lapis `#2d7dd2` secondary, ink `#07090f` bg, silk `#f6f1e3` fg). No template purple/zinc.
- Primitives library: **Base UI** (`@base-ui-components/react`), not Radix.
- All metrics queries **workspace-scoped** via `requireUserWorkspace(user.id)` — no cross-workspace leakage.
- **Back up `apps/web/src/app/globals.css` before any shadcn CLI run.** Never accept a CLI overwrite of the `@theme` block.
- API module pattern: `new Elysia({ prefix, tags }).use(authPlugin).get(path, handler, { auth: true, ... })`, register in `apps/api/src/index.ts`.
- Metrics query code lives in `apps/api/src/services/metrics.ts` (codebase convention — services do drizzle), **not** `packages/db` (deviation from spec §C.1, intentional).
- API tests: Bun test in `apps/api/tests/`, using `./helpers` (`register`, `cookieValue`, `cleanupByEmail`, `API_URL`). Run with a live API on :3011.
- i18n: update all three locales `messages/{uz,ru,en}.json`.
- Every task ends by running `bunx turbo check-types` for touched packages; keep it green.

---

## File Structure

**Foundation (apps/web):**
- Modify: `src/lib/utils.ts` — `cn` → clsx + tailwind-merge
- Modify: `src/app/globals.css` — add `@theme inline` shadcn token bridge + `tw-animate-css` import
- Create: `components.json` — shadcn config (Base UI, Tailwind v4)
- Create: `src/components/ui/{card,button,badge,separator,skeleton,chart,tooltip}.tsx` — shadcn primitives

**Metrics (apps/api):**
- Create: `src/services/metrics.ts` — drizzle query functions
- Create: `src/modules/metrics/index.ts` — Elysia `metricsModule`, `GET /overview`
- Modify: `src/index.ts` — `.use(metricsModule)`
- Create: `tests/metrics.test.ts` — endpoint + isolation + auth tests

**Dashboard (apps/web):**
- Create: `src/components/app/KpiCard.tsx` — client, value + delta + sparkline
- Create: `src/components/app/TrendChart.tsx` — client, Recharts area chart
- Create: `src/components/app/ActivityFeed.tsx` — server, real rows
- Modify: `src/app/[locale]/(app)/app/dashboard/page.tsx` — RSC fetch + assemble
- Modify: `messages/{uz,ru,en}.json` — relabel leads → contacts

---

## Phase 1 — Foundation

### Task 1: Install deps + upgrade `cn`

**Files:**
- Modify: `apps/web/package.json` (via bun add)
- Modify: `apps/web/src/lib/utils.ts`
- Test: `apps/web/src/lib/utils.test.ts`

**Interfaces:**
- Produces: `cn(...inputs: ClassValue[]): string` — merges Tailwind classes, later class wins on conflict.

- [ ] **Step 1: Install dependencies**

```bash
cd apps/web
bun add clsx tailwind-merge class-variance-authority recharts @base-ui-components/react
bun add -d tw-animate-css
```

- [ ] **Step 2: Write the failing test**

Create `apps/web/src/lib/utils.test.ts`:
```ts
import { expect, test } from "bun:test";
import { cn } from "./utils";

test("cn merges conflicting tailwind classes, last wins", () => {
  expect(cn("px-2", "px-4")).toBe("px-4");
});

test("cn drops falsy values", () => {
  expect(cn("a", false, null, undefined, "b")).toBe("a b");
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd apps/web && bun test src/lib/utils.test.ts`
Expected: FAIL — current `cn` returns `"px-2 px-4"`, not `"px-4"`.

- [ ] **Step 4: Upgrade `cn`**

Replace `apps/web/src/lib/utils.ts` entirely:
```ts
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/web && bun test src/lib/utils.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Typecheck (existing cn callers unaffected)**

Run: `bunx turbo check-types --filter=@replyra/web`
Expected: 0 errors.

- [ ] **Step 7: Commit**

```bash
git add apps/web/package.json apps/web/src/lib/utils.ts apps/web/src/lib/utils.test.ts bun.lock
git commit -m "feat(web): shadcn deps + cn upgrade (clsx/tailwind-merge)"
```

---

### Task 2: Token bridge in globals.css

**Files:**
- Backup: `apps/web/src/app/globals.css` → `globals.css.bak`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**
- Produces: shadcn CSS variables (`--background`, `--card`, `--primary`, `--secondary`, `--muted`, `--muted-foreground`, `--border`, `--input`, `--ring`, `--radius`, `--chart-1..5`) resolving to brand colors.

- [ ] **Step 1: Back up globals.css**

```bash
cp apps/web/src/app/globals.css apps/web/src/app/globals.css.bak
```

- [ ] **Step 2: Add tw-animate-css import**

At the top of `globals.css`, immediately after `@import "tailwindcss";` add:
```css
@import "tw-animate-css";
```

- [ ] **Step 3: Add the shadcn token bridge**

Append this block to the END of `globals.css` (after all existing utilities). It maps shadcn's semantic names onto the existing Digital Silk Road palette. `@theme inline` makes them available as Tailwind color utilities (`bg-background`, `text-primary`, etc.):
```css
/* ── shadcn semantic tokens → Digital Silk Road palette (dark-only) ── */
:root {
  --background: var(--color-ink);
  --foreground: var(--color-silk);
  --card: var(--color-ink-2);
  --card-foreground: var(--color-silk);
  --popover: var(--color-ink-2);
  --popover-foreground: var(--color-silk);
  --primary: var(--color-gold);
  --primary-foreground: var(--color-ink);
  --secondary: var(--color-lapis);
  --secondary-foreground: var(--color-silk);
  --accent: var(--color-ink-3);
  --accent-foreground: var(--color-silk);
  --muted: var(--color-ink-3);
  --muted-foreground: var(--color-muted);
  --destructive: #ff6b6b;
  --destructive-foreground: var(--color-silk);
  --border: var(--color-line);
  --input: var(--color-line);
  --ring: var(--color-gold);
  --radius: 0.75rem;
  --chart-1: var(--color-gold);
  --chart-2: var(--color-lapis-glow);
  --chart-3: var(--color-lapis);
  --chart-4: var(--color-gold-soft);
  --chart-5: var(--color-muted);
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-muted-token: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --radius-shadcn: var(--radius);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
}
```

> Note: the existing `@theme` block already defines `--color-muted` as the grey `#8993ab`. To avoid a clash, the shadcn "muted surface" is exposed as `--color-muted-token` above; `--color-muted-foreground` keeps the grey. Components in later tasks use `bg-card`, `text-muted-foreground`, `border-border`, `text-primary`.

- [ ] **Step 4: Verify dev server compiles**

Run: `cd apps/web && bun run build 2>&1 | tail -20`
Expected: build succeeds (Tailwind parses the new tokens; no "unknown utility" errors).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/globals.css
git commit -m "feat(web): shadcn token bridge mapping brand palette to semantic tokens"
```

---

### Task 3: Generate shadcn (Base UI) primitives

**Files:**
- Create: `apps/web/components.json`
- Create: `apps/web/src/components/ui/{card,button,badge,separator,skeleton,tooltip,chart}.tsx`

**Interfaces:**
- Produces: `Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter` from `@/components/ui/card`; `Badge` from `@/components/ui/badge`; `ChartContainer, ChartTooltip, ChartTooltipContent` from `@/components/ui/chart`; `Skeleton` from `@/components/ui/skeleton`.

- [ ] **Step 1: Create components.json**

Create `apps/web/components.json` (Base UI + Tailwind v4, no light theme):
```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": true,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "src/app/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  }
}
```

- [ ] **Step 2: Add primitives via shadcn CLI**

Run (accept prompts; the CLI reads `components.json`):
```bash
cd apps/web
bunx shadcn@latest add card badge button separator skeleton tooltip chart
```
Expected: files created under `src/components/ui/`. If the CLI defaults to Radix imports, that is acceptable — but if a Base UI registry flag is offered, choose Base UI. If the CLI cannot resolve Base UI for a component, generate it and manually swap `@radix-ui/react-*` imports for the `@base-ui-components/react` equivalent (or keep the primitive if it has no Radix dependency, e.g. `card`, `badge`, `skeleton`, which are plain divs).

- [ ] **Step 3: Verify generated files use brand tokens**

Open `src/components/ui/card.tsx`. Confirm it references `bg-card`, `text-card-foreground`, `border` (which now resolve to brand). If it hardcodes colors, replace with the semantic classes. `Card` base className should be:
```
"bg-card text-card-foreground flex flex-col gap-6 rounded-xl border py-6 shadow-sm"
```

- [ ] **Step 4: Typecheck**

Run: `bunx turbo check-types --filter=@replyra/web`
Expected: 0 errors. (Fix any missing peer imports the CLI introduced.)

- [ ] **Step 5: Commit**

```bash
git add apps/web/components.json apps/web/src/components/ui
git commit -m "feat(web): add shadcn primitives (card, badge, button, chart, skeleton, tooltip)"
```

---

### Task 4: Foundation smoke check

**Files:**
- Temporary edit: `apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx` (reverted after check)

- [ ] **Step 1: Drop a throwaway Card at the top of the dashboard**

Temporarily add near the top of the dashboard return (inside the root `<div>`), importing `Card`:
```tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
// ...
<Card className="mb-6">
  <CardHeader><CardTitle>Foundation check</CardTitle></CardHeader>
  <CardContent>
    <button className="bg-primary text-primary-foreground rounded-md px-4 py-2">Gold on ink</button>
  </CardContent>
</Card>
```

- [ ] **Step 2: Run the app and verify brand colors**

Run: `bun dev` (from repo root). Open `http://localhost:3000/uz/app/dashboard`.
Expected: the Card has a deep-ink surface with hairline border; the button is **gold** with dark text. This confirms the token bridge feeds shadcn primitives.

- [ ] **Step 3: Revert the throwaway edit**

```bash
git checkout apps/web/src/app/[locale]/\(app\)/app/dashboard/page.tsx
```
(No commit — this task is verification only.)

---

## Phase 2 — Metrics API

### Task 5: KPI count queries + deltas

**Files:**
- Create: `apps/api/src/services/metrics.ts`
- Test: `apps/api/tests/metrics.test.ts` (created here, extended later)

**Interfaces:**
- Produces:
  - `getChatCount(workspaceId: string): Promise<number>`
  - `getActiveAgentCount(workspaceId: string): Promise<number>`
  - `getUniqueContacts(workspaceId: string, days?: number): Promise<number>`
  - `getPeriodCount(table, workspaceId, dateCol, sinceDays, untilDays?): Promise<number>` (internal)
  - `pctDelta(current: number, previous: number): number` — rounded % change, 0 when previous is 0.

- [ ] **Step 1: Write the failing test (workspace isolation for chat count via endpoint later; here unit-test pctDelta)**

Append to `apps/api/tests/metrics.test.ts` (create file):
```ts
import { expect, test } from "bun:test";
import { pctDelta } from "../src/services/metrics";

test("pctDelta computes rounded percent change", () => {
  expect(pctDelta(120, 100)).toBe(20);
  expect(pctDelta(80, 100)).toBe(-20);
});

test("pctDelta returns 0 when previous is 0 (no divide-by-zero)", () => {
  expect(pctDelta(50, 0)).toBe(0);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test tests/metrics.test.ts`
Expected: FAIL — `pctDelta` not exported.

- [ ] **Step 3: Implement metrics.ts KPI functions**

Create `apps/api/src/services/metrics.ts`:
```ts
import { and, count, countDistinct, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@replyra/db";

export function pctDelta(current: number, previous: number): number {
  if (previous === 0) return 0;
  return Math.round(((current - previous) / previous) * 100);
}

export async function getChatCount(workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.conversations)
    .where(eq(schema.conversations.workspaceId, workspaceId));
  return row?.n ?? 0;
}

export async function getActiveAgentCount(workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.workspaceId, workspaceId),
        eq(schema.agents.status, "active"),
      ),
    );
  return row?.n ?? 0;
}

export async function getUniqueContacts(
  workspaceId: string,
  days = 7,
): Promise<number> {
  const [row] = await db
    .select({ n: countDistinct(schema.conversations.externalChatId) })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        gte(
          schema.conversations.startedAt,
          sql`now() - (${days} || ' days')::interval`,
        ),
      ),
    );
  return row?.n ?? 0;
}

/** Count rows in a window [sinceDays..untilDays) ago on conversations.startedAt. */
async function getConversationPeriodCount(
  workspaceId: string,
  sinceDays: number,
  untilDays = 0,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        gte(
          schema.conversations.startedAt,
          sql`now() - (${sinceDays} || ' days')::interval`,
        ),
        lt(
          schema.conversations.startedAt,
          sql`now() - (${untilDays} || ' days')::interval`,
        ),
      ),
    );
  return row?.n ?? 0;
}

export async function getChatDelta(workspaceId: string): Promise<number> {
  const [cur, prev] = await Promise.all([
    getConversationPeriodCount(workspaceId, 14, 0),
    getConversationPeriodCount(workspaceId, 28, 14),
  ]);
  return pctDelta(cur, prev);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test tests/metrics.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/services/metrics.ts apps/api/tests/metrics.test.ts
git commit -m "feat(api): metrics KPI count queries + pctDelta"
```

---

### Task 6: Average response latency (SQL window)

**Files:**
- Modify: `apps/api/src/services/metrics.ts`

**Interfaces:**
- Produces: `getAvgResponseLatencySec(workspaceId: string, days?: number): Promise<number | null>` — average seconds from a user message to the next assistant message; `null` when no pairs.

- [ ] **Step 1: Implement the window query**

Append to `apps/api/src/services/metrics.ts`:
```ts
export async function getAvgResponseLatencySec(
  workspaceId: string,
  days = 14,
): Promise<number | null> {
  const rows = await db.execute(sql`
    select avg(extract(epoch from (t.assistant_at - t.user_at)))::float8 as avg_sec
    from (
      select
        m.created_at as user_at,
        lead(m.created_at) over (
          partition by m.conversation_id order by m.created_at
        ) as assistant_at,
        m.role,
        lead(m.role) over (
          partition by m.conversation_id order by m.created_at
        ) as next_role
      from messages m
      join conversations c on c.id = m.conversation_id
      where c.workspace_id = ${workspaceId}
        and m.created_at > now() - (${days} || ' days')::interval
    ) t
    where t.role = 'user' and t.next_role = 'assistant'
  `);
  // drizzle-orm/postgres-js returns a RowList (array-like)
  const first = (rows as unknown as Array<{ avg_sec: number | null }>)[0];
  const v = first?.avg_sec;
  return v == null ? null : Math.round(v * 10) / 10;
}
```

- [ ] **Step 2: Manual sanity check against the DB**

Run (with a workspace that has messages; replace `<WS_ID>`):
```bash
psql -d replyra -c "select count(*) from messages;"
```
Expected: returns a count without error (confirms table/columns exist for the query). Full correctness is asserted via the endpoint test in Task 8.

- [ ] **Step 3: Typecheck**

Run: `bunx turbo check-types --filter=@replyra/api`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/services/metrics.ts
git commit -m "feat(api): avg response latency via SQL window function"
```

---

### Task 7: Conversation trend + recent activity

**Files:**
- Modify: `apps/api/src/services/metrics.ts`

**Interfaces:**
- Produces:
  - `getConversationTrend(workspaceId: string, days?: number): Promise<{ day: string; count: number }[]>` — zero-filled daily counts, oldest→newest.
  - `getRecentActivity(workspaceId: string, limit?: number): Promise<ActivityItem[]>` where `ActivityItem = { type: "agentCreated" | "conversationStarted" | "docUploaded"; label: string; at: string; channel?: string }`.

- [ ] **Step 1: Implement trend (zero-filled via generate_series)**

Append to `apps/api/src/services/metrics.ts`:
```ts
export async function getConversationTrend(
  workspaceId: string,
  days = 14,
): Promise<{ day: string; count: number }[]> {
  const rows = await db.execute(sql`
    select to_char(d.day, 'YYYY-MM-DD') as day,
           coalesce(count(c.id), 0)::int as count
    from generate_series(
      (now() - (${days - 1} || ' days')::interval)::date,
      now()::date,
      '1 day'
    ) as d(day)
    left join conversations c
      on c.workspace_id = ${workspaceId}
     and c.started_at::date = d.day
    group by d.day
    order by d.day
  `);
  return rows as unknown as { day: string; count: number }[];
}
```

- [ ] **Step 2: Implement recent activity (merge 3 real sources)**

Append:
```ts
import { desc } from "drizzle-orm";

export type ActivityItem = {
  type: "agentCreated" | "conversationStarted" | "docUploaded";
  label: string;
  at: string;
  channel?: string;
};

export async function getRecentActivity(
  workspaceId: string,
  limit = 8,
): Promise<ActivityItem[]> {
  const [agents, convos, sources] = await Promise.all([
    db
      .select({ name: schema.agents.name, at: schema.agents.createdAt })
      .from(schema.agents)
      .where(eq(schema.agents.workspaceId, workspaceId))
      .orderBy(desc(schema.agents.createdAt))
      .limit(limit),
    db
      .select({
        name: schema.conversations.contactName,
        channel: schema.conversations.channel,
        at: schema.conversations.startedAt,
      })
      .from(schema.conversations)
      .where(eq(schema.conversations.workspaceId, workspaceId))
      .orderBy(desc(schema.conversations.startedAt))
      .limit(limit),
    db
      .select({ name: schema.knowledgeSources.name, at: schema.knowledgeSources.createdAt })
      .from(schema.knowledgeSources)
      .where(eq(schema.knowledgeSources.workspaceId, workspaceId))
      .orderBy(desc(schema.knowledgeSources.createdAt))
      .limit(limit),
  ]);

  const items: ActivityItem[] = [
    ...agents.map((a) => ({
      type: "agentCreated" as const,
      label: a.name,
      at: a.at.toISOString(),
    })),
    ...convos.map((c) => ({
      type: "conversationStarted" as const,
      label: c.name ?? "",
      channel: c.channel,
      at: c.at.toISOString(),
    })),
    ...sources.map((s) => ({
      type: "docUploaded" as const,
      label: s.name,
      at: s.at.toISOString(),
    })),
  ];

  return items
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, limit);
}
```

- [ ] **Step 3: Typecheck**

Run: `bunx turbo check-types --filter=@replyra/api`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/services/metrics.ts
git commit -m "feat(api): conversation trend + recent activity queries"
```

---

### Task 8: `/metrics/overview` endpoint + registration + tests

**Files:**
- Create: `apps/api/src/modules/metrics/index.ts`
- Modify: `apps/api/src/index.ts`
- Modify: `apps/api/tests/metrics.test.ts`

**Interfaces:**
- Consumes: all functions from `services/metrics.ts`; `authPlugin`, `requireUserWorkspace`.
- Produces: `GET /metrics/overview` returning
  ```ts
  {
    kpis: {
      chats: number; contacts: number; activeAgents: number; avgLatencySec: number | null;
      deltas: { chats: number };
    };
    trend: { day: string; count: number }[];
    activity: { type: string; label: string; at: string; channel?: string }[];
  }
  ```
- Produces: `metricsModule` added to the `App` type so Eden exposes `api.metrics.overview.get()`.

- [ ] **Step 1: Write the failing endpoint tests**

Append to `apps/api/tests/metrics.test.ts`:
```ts
import { beforeAll, afterAll } from "bun:test";
import { testEmail, register, cookieValue, cleanupByEmail, API_URL } from "./helpers";

let email: string;
let cookie: string;

beforeAll(async () => {
  email = testEmail();
  const reg = await register(email);
  cookie = cookieValue(reg.cookie);
});

afterAll(async () => {
  await cleanupByEmail(email);
});

test("GET /metrics/overview requires auth", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`);
  expect(res.status).toBe(401);
});

test("GET /metrics/overview returns the overview shape for a fresh workspace", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`, { headers: { cookie } });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data.kpis.chats).toBe(0);
  expect(data.kpis.activeAgents).toBe(0);
  expect(data.kpis.contacts).toBe(0);
  expect(Array.isArray(data.trend)).toBe(true);
  expect(data.trend.length).toBe(14);
  expect(Array.isArray(data.activity)).toBe(true);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run (needs API running on :3011 — start `bun dev` first if not): `cd apps/api && bun test tests/metrics.test.ts`
Expected: the two endpoint tests FAIL (404, route not mounted).

- [ ] **Step 3: Implement the metrics module**

Create `apps/api/src/modules/metrics/index.ts`:
```ts
import { Elysia, t } from "elysia";
import { authPlugin } from "../auth/plugin";
import { requireUserWorkspace } from "../../services/workspace";
import {
  getChatCount,
  getChatDelta,
  getActiveAgentCount,
  getUniqueContacts,
  getAvgResponseLatencySec,
  getConversationTrend,
  getRecentActivity,
} from "../../services/metrics";

export const metricsModule = new Elysia({ prefix: "/metrics", tags: ["metrics"] })
  .use(authPlugin)
  .get(
    "/overview",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id);
      const [chats, chatsDelta, activeAgents, contacts, avgLatencySec, trend, activity] =
        await Promise.all([
          getChatCount(ws.id),
          getChatDelta(ws.id),
          getActiveAgentCount(ws.id),
          getUniqueContacts(ws.id, 7),
          getAvgResponseLatencySec(ws.id, 14),
          getConversationTrend(ws.id, 14),
          getRecentActivity(ws.id, 8),
        ]);
      return {
        kpis: { chats, contacts, activeAgents, avgLatencySec, deltas: { chats: chatsDelta } },
        trend,
        activity,
      };
    },
    {
      auth: true,
      response: t.Object({
        kpis: t.Object({
          chats: t.Number(),
          contacts: t.Number(),
          activeAgents: t.Number(),
          avgLatencySec: t.Union([t.Number(), t.Null()]),
          deltas: t.Object({ chats: t.Number() }),
        }),
        trend: t.Array(t.Object({ day: t.String(), count: t.Number() })),
        activity: t.Array(
          t.Object({
            type: t.String(),
            label: t.String(),
            at: t.String(),
            channel: t.Optional(t.String()),
          }),
        ),
      }),
    },
  );
```

- [ ] **Step 4: Register the module**

In `apps/api/src/index.ts`, add the import near the other module imports:
```ts
import { metricsModule } from "./modules/metrics";
```
And add `.use(metricsModule)` to the app chain, next to `.use(agentsModule)`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd apps/api && bun test tests/metrics.test.ts`
Expected: PASS (all 5 tests). Restart `bun dev` first so the API picks up the new route.

- [ ] **Step 6: Typecheck (Eden App type includes metrics)**

Run: `bunx turbo check-types --filter=@replyra/api`
Expected: 0 errors.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/metrics apps/api/src/index.ts apps/api/tests/metrics.test.ts
git commit -m "feat(api): GET /metrics/overview endpoint + tests"
```

---

## Phase 3 — Dashboard UI

### Task 9: KpiCard component (value + delta + sparkline)

**Files:**
- Create: `apps/web/src/components/app/KpiCard.tsx`

**Interfaces:**
- Consumes: `Card` from `@/components/ui/card`, `recharts`.
- Produces: `KpiCard` — props `{ label: string; value: string; delta?: number; deltaGoodWhenUp?: boolean; series?: number[]; icon?: React.ReactNode }`.

- [ ] **Step 1: Implement KpiCard (client)**

Create `apps/web/src/components/app/KpiCard.tsx`:
```tsx
"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function KpiCard({
  label,
  value,
  delta,
  deltaGoodWhenUp = true,
  series,
  icon,
}: {
  label: string;
  value: string;
  delta?: number;
  deltaGoodWhenUp?: boolean;
  series?: number[];
  icon?: React.ReactNode;
}) {
  const up = (delta ?? 0) >= 0;
  const good = up === deltaGoodWhenUp;
  const data = (series ?? []).map((v, i) => ({ i, v }));

  return (
    <Card className="gap-0 p-5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {icon && <span className="text-muted-foreground">{icon}</span>}
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="font-[var(--font-display)] text-3xl font-bold text-foreground">
          {value}
        </div>
        {data.length > 1 && (
          <div className="h-10 w-24">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={`spark-${label}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-gold)" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="var(--color-gold)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="v"
                  stroke="var(--color-gold)"
                  strokeWidth={1.5}
                  fill={`url(#spark-${label})`}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
      {delta !== undefined && (
        <div
          className={cn(
            "mt-1.5 flex items-center gap-1 text-xs",
            good ? "text-[#3ddc84]" : "text-[#ff6b6b]",
          )}
        >
          {up ? "▲" : "▼"} {Math.abs(delta)}%
        </div>
      )}
    </Card>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `bunx turbo check-types --filter=@replyra/web`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/app/KpiCard.tsx
git commit -m "feat(web): KpiCard with delta + sparkline"
```

---

### Task 10: TrendChart component (Recharts area)

**Files:**
- Create: `apps/web/src/components/app/TrendChart.tsx`

**Interfaces:**
- Consumes: `Card, CardHeader, CardTitle, CardContent` from `@/components/ui/card`, `recharts`.
- Produces: `TrendChart` — props `{ title: string; data: { day: string; count: number }[] }`.

- [ ] **Step 1: Implement TrendChart (client)**

Create `apps/web/src/components/app/TrendChart.tsx`:
```tsx
"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TrendChart({
  title,
  data,
}: {
  title: string;
  data: { day: string; count: number }[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-gold)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--color-gold)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--color-line)"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="day"
                tickFormatter={(d: string) => d.slice(5)}
                tick={{ fill: "var(--color-muted)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "var(--color-muted)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={32}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--color-ink-2)",
                  border: "1px solid var(--color-line)",
                  borderRadius: 12,
                  color: "var(--color-silk)",
                }}
                labelStyle={{ color: "var(--color-muted)" }}
              />
              <Area
                type="monotone"
                dataKey="count"
                stroke="var(--color-gold)"
                strokeWidth={2}
                fill="url(#trendFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `bunx turbo check-types --filter=@replyra/web`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/app/TrendChart.tsx
git commit -m "feat(web): TrendChart area chart"
```

---

### Task 11: ActivityFeed component

**Files:**
- Create: `apps/web/src/components/app/ActivityFeed.tsx`

**Interfaces:**
- Consumes: `Card, CardHeader, CardTitle, CardContent`. Time formatting and label rendering are injected by the caller (dashboard page) via `formatTime` and `render` callbacks, so this component stays server-safe and i18n-agnostic.
- Produces: `ActivityFeed` — props `{ title: string; emptyLabel: string; items: { type: string; label: string; at: string; channel?: string }[]; render: (item: Item) => string; formatTime: (iso: string) => string }`.

- [ ] **Step 1: Implement ActivityFeed (server component; formats time inline)**

Create `apps/web/src/components/app/ActivityFeed.tsx`:
```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Item = { type: string; label: string; at: string; channel?: string };

export default function ActivityFeed({
  title,
  emptyLabel,
  items,
  render,
  formatTime,
}: {
  title: string;
  emptyLabel: string;
  items: Item[];
  render: (item: Item) => string;
  formatTime: (iso: string) => string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          <div className="space-y-1">
            {items.map((a, i) => (
              <div
                key={`${a.type}-${a.at}-${i}`}
                className="flex items-center gap-4 border-b border-border py-3 last:border-0"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    a.type === "conversationStarted" ? "bg-secondary" : "bg-primary"
                  }`}
                />
                <span className="flex-1 text-sm text-foreground/90">{render(a)}</span>
                <span className="text-xs text-muted-foreground">{formatTime(a.at)}</span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `bunx turbo check-types --filter=@replyra/web`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/app/ActivityFeed.tsx
git commit -m "feat(web): ActivityFeed component with empty state"
```

---

### Task 12: i18n label updates

**Files:**
- Modify: `apps/web/messages/uz.json`, `ru.json`, `en.json`

- [ ] **Step 1: Update the leads label + add contacts/quickAction keys**

In each `messages/<locale>.json`, under `dashboard.stats`, change the `leads` value and add `conversationStarted` under `dashboard.activity` if missing:

uz.json:
```json
"stats": { "chats": "Jami chatlar", "leads": "Yangi kontaktlar", "agents": "Faol agentlar", "response": "O'rtacha javob" }
```
Add under `dashboard.activity` (if not present):
```json
"conversationStarted": "Yangi suhbat: {name}",
"emptyActivity": "Hozircha faollik yo'q"
```

ru.json: `"leads": "Новые контакты"`, `"conversationStarted": "Новый диалог: {name}"`, `"emptyActivity": "Пока нет активности"`.
en.json: `"leads": "New contacts"`, `"conversationStarted": "New conversation: {name}"`, `"emptyActivity": "No activity yet"`.

- [ ] **Step 2: Verify JSON is valid**

Run: `cd apps/web && bun -e "for (const l of ['uz','ru','en']) JSON.parse(require('fs').readFileSync('messages/'+l+'.json'))" && echo OK`
Expected: `OK`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/messages
git commit -m "i18n(web): relabel leads->contacts, add activity keys"
```

---

### Task 13: Assemble the dashboard page

**Files:**
- Modify: `apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx`

**Interfaces:**
- Consumes: `serverApi` from `@/lib/api-server`, `KpiCard`, `TrendChart`, `ActivityFeed`, existing `PageHeader`.

- [ ] **Step 1: Rewrite the dashboard page (RSC fetch + assemble)**

Replace `apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx` entirely:
```tsx
import { getTranslations, setRequestLocale, getFormatter } from "next-intl/server";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import PageHeader from "@/components/app/PageHeader";
import KpiCard from "@/components/app/KpiCard";
import TrendChart from "@/components/app/TrendChart";
import ActivityFeed from "@/components/app/ActivityFeed";
import { Link } from "@/i18n/routing";
import {
  MessageSquare, UserPlus, Bot, Zap, Plus, Upload, Plug, BarChart3,
} from "lucide-react";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);
  const t = await getTranslations("dashboard");
  const format = await getFormatter();

  const api = await serverApi();
  const { data, error } = await api.metrics.overview.get();
  if (error) redirect(`/${locale}/login`);

  const { kpis, trend, activity } = data;
  const spark = trend.map((d) => d.count);
  const fmtLatency = kpis.avgLatencySec == null ? "—" : `${kpis.avgLatencySec}s`;

  const quickActions = [
    { icon: Plus, label: t("newAgent"), href: "/app/agents/new" },
    { icon: Upload, label: t("uploadDoc"), href: "/app/knowledge" },
    { icon: Plug, label: t("connectChannel"), href: "/app/integrations" },
    { icon: BarChart3, label: t("viewAnalytics"), href: "/app/analytics" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={t("welcome", { name: user.name ?? "" })} subtitle={t("subtitle")} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label={t("stats.chats")} value={String(kpis.chats)} delta={kpis.deltas.chats}
          series={spark} icon={<MessageSquare className="h-4 w-4" />} />
        <KpiCard label={t("stats.leads")} value={String(kpis.contacts)}
          series={spark} icon={<UserPlus className="h-4 w-4" />} />
        <KpiCard label={t("stats.agents")} value={String(kpis.activeAgents)}
          icon={<Bot className="h-4 w-4" />} />
        <KpiCard label={t("stats.response")} value={fmtLatency} deltaGoodWhenUp={false}
          icon={<Zap className="h-4 w-4" />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TrendChart title={t("recentActivity")} data={trend} />
        </div>
        <div className="space-y-6">
          <ActivityFeed
            title={t("recentActivity")}
            emptyLabel={t("activity.emptyActivity")}
            items={activity}
            formatTime={(iso) => format.relativeTime(new Date(iso))}
            render={(a) =>
              a.type === "agentCreated" ? t("activity.agentCreated", { name: a.label })
              : a.type === "docUploaded" ? t("activity.docUploaded", { name: a.label })
              : t("activity.conversationStarted", { name: a.label || a.channel || "" })
            }
          />
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="mb-4 font-[var(--font-display)] text-base font-semibold text-foreground">
              {t("quickActions")}
            </h3>
            <div className="space-y-2">
              {quickActions.map((a) => {
                const Icon = a.icon;
                return (
                  <Link key={a.href} href={a.href}
                    className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-foreground/80 transition-colors hover:bg-white/[0.04] hover:text-foreground">
                    <span className="grid h-8 w-8 place-items-center rounded-lg border border-border text-primary transition-colors group-hover:border-primary/40">
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </span>
                    {a.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
```

> The two "recentActivity" titles reuse one key; if distinct titles are wanted, add `dashboard.trendTitle` in Task 12. Kept as-is to avoid scope creep — adjust in verification if it reads oddly.

- [ ] **Step 2: Typecheck**

Run: `bunx turbo check-types --filter=@replyra/web`
Expected: 0 errors. (Eden `api.metrics.overview.get()` is typed from Task 8.)

- [ ] **Step 3: Commit**

```bash
git add "apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx"
git commit -m "feat(web): rebuild dashboard on shadcn with real metrics + charts"
```

---

### Task 14: Full verification + cleanup

**Files:**
- Delete: `apps/web/src/app/globals.css.bak`
- Possibly modify: `apps/web/messages/*` (if titles read oddly)

- [ ] **Step 1: Typecheck, lint, build**

Run:
```bash
bunx turbo check-types
cd /Users/macbookpro/development/better-than-zowy-ai && bun run lint
bunx turbo build
```
Expected: check-types all green, lint 0 errors, build succeeds.

- [ ] **Step 2: Run the metrics test suite**

Run (API on :3011 + worker up): `cd apps/api && bun test tests/metrics.test.ts`
Expected: all tests PASS.

- [ ] **Step 3: Live drive the dashboard**

Start `bun dev`. Log in (`/uz/signup` if needed), open `/uz/app/dashboard`. Verify:
- 4 KPI cards render real numbers (0s on a fresh workspace), sparklines draw, no demo badge.
- Trend area chart renders 14 x-axis days, gold fill.
- Activity feed shows real rows or the empty state.
- Create an agent + set it active → refresh → "Faol agentlar" increments and activity shows "agentCreated".

- [ ] **Step 4: Remove the backup file**

```bash
rm apps/web/src/app/globals.css.bak
git add -A && git commit -m "chore(web): remove globals.css backup after token bridge"
```

- [ ] **Step 5: Final commit if any tweaks were made**

```bash
git add -A && git commit -m "polish(web): dashboard verification tweaks" || echo "nothing to commit"
```

---

## Self-Review Notes

- **Spec coverage:** §3 foundation → Tasks 1–4; §4 dashboard → Tasks 9–13; §5 metrics → Tasks 5–8; §6 i18n → Task 12. Deltas: spec had deltas per KPI; plan ships chats delta (has clean current/prev windows) — contacts/agents/latency show value + sparkline without a delta badge to avoid noisy or misleading period math on sparse data. Acceptable narrowing; note for reviewer.
- **Deviation:** metrics queries live in `apps/api/src/services/metrics.ts`, not `packages/db` (§C.1) — matches codebase convention.
- **Base UI caveat:** Task 3 may fall back to Radix imports if the CLI lacks a Base UI registry for a component; steps allow manual swap. Non-blocking for shipping.
- **Empty-workspace safety:** `pctDelta` guards divide-by-zero; trend zero-fills; activity has an empty state; latency renders "—" when null.
