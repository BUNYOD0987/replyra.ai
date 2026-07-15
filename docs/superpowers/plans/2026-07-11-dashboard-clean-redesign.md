# Replyra Clean Dashboard Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the DAVRA v2 dark-only theme with a clean neutral light+dark theme (shadcn dashboard-01 style) across the app shell and fully redesign the dashboard page, while leaving the marketing landing and auth pages visually untouched (pinned dark).

**Architecture:** All theming lives in `apps/web/src/app/globals.css` (Tailwind v4 CSS-first). We re-map shadcn semantic tokens to neutral light/dark palettes switched via `next-themes` (class strategy), while keeping the raw DAVRA palette + decorative utilities (`.bg-aurora`, `.glass`, `.card-pro`, …) intact for the landing, which gets pinned `dark`. The dashboard page is rebuilt from new components (KpiCard, DashboardChart with period toggle, ChannelsCard, RecentConversations, ActivityFeed). The API `metrics` module gains a channel breakdown, recent conversations, and a parameterized trend endpoint.

**Tech Stack:** Next.js 16 App Router (RSC), Tailwind CSS v4, shadcn/ui (new-york), next-themes, Recharts 3, Elysia + Eden Treaty, Drizzle, bun test.

**Spec:** `docs/superpowers/specs/2026-07-11-dashboard-clean-redesign-design.md`

## Global Constraints

- Landing (`components/sections/*`, `components/layout/{Nav,Footer}.tsx`, `[locale]/page.tsx`) and auth pages keep their current DAVRA look — do NOT restyle them; they get a pinned `dark` class only.
- Raw palette tokens (`--color-ink*`, `--color-lapis*`, `--color-gold*`, `--color-silk`, `--color-muted`, `--color-line`), gradients, decorative utilities (`.bg-aurora`, `.glass`, `.card-pro`, `.card-glass`, `.text-gradient*`, `.glow`, `.btn-glow`, `.hairline`, `.eyebrow`) MUST remain defined in globals.css — landing uses them.
- App scope = `apps/web/src/components/app/*` + `apps/web/src/app/[locale]/(app)/**`. Only these get the clean restyle.
- Gold stays the accent: `--primary` in both themes. Lapis is demoted to `--chart-2` / info. `--secondary` becomes neutral.
- Radius: `--radius: 0.625rem`.
- Numbers in KPI cards and tables use `font-mono tabular-nums` (JetBrains Mono already loaded).
- i18n: every new user-facing string gets keys in ALL THREE files `apps/web/messages/{en,ru,uz}.json`.
- Commit messages: Conventional Commits, end with `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.
- Run commands from repo root unless stated otherwise. Package manager is `bun`.

---

### Task 1: Neutral light/dark tokens in globals.css

**Files:**
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**
- Produces: semantic tokens (`--background`, `--card`, `--primary`, …) valid in `:root` (light) and `.dark`; Tailwind `dark:` variant driven by `.dark` class; all raw palette tokens and decorative utilities unchanged for the landing.

- [ ] **Step 1: Add the dark custom-variant and replace the token blocks**

In `apps/web/src/app/globals.css`:

1. Directly after the two `@import` lines, add:

```css
@custom-variant dark (&:is(.dark *));
```

2. Keep the entire `@theme { ... }` block (raw palette, fonts, radii, gradients, shadows, easing) unchanged — the landing depends on all of it.

3. Replace the first `:root { ... }` block (lines with `color-scheme: dark` and sidebar tokens) AND the second `:root { ... }` block (shadcn semantic tokens, currently at the bottom) with this single pair:

```css
/* ── Semantic tokens — "Replyra Clean" (light) ── */
:root {
  --background: #fafafa;
  --foreground: #0a0a0a;
  --card: #ffffff;
  --card-foreground: #0a0a0a;
  --popover: #ffffff;
  --popover-foreground: #0a0a0a;
  --primary: #c9962e;            /* gold, deepened for light bg */
  --primary-foreground: #1c1305;
  --secondary: #f5f5f5;
  --secondary-foreground: #171717;
  --accent: #f5f5f5;
  --accent-foreground: #171717;
  --muted: #f5f5f5;
  --muted-foreground: #737373;
  --destructive: #dc2626;
  --destructive-foreground: #fafafa;
  --success: #16a34a;
  --success-foreground: #fafafa;
  --border: #e5e5e5;
  --input: #e5e5e5;
  --ring: #c9962e;
  --radius: 0.625rem;
  --chart-1: #c9962e;
  --chart-2: #2d7dd2;
  --chart-3: #4ba3ff;
  --chart-4: #a3a3a3;
  --chart-5: #737373;
  --sidebar: #fafafa;
  --sidebar-foreground: #0a0a0a;
  --sidebar-primary: #c9962e;
  --sidebar-primary-foreground: #1c1305;
  --sidebar-accent: #efefef;
  --sidebar-accent-foreground: #171717;
  --sidebar-border: #e5e5e5;
  --sidebar-ring: #c9962e;
}

/* ── Semantic tokens — "Replyra Clean" (dark) ── */
.dark {
  color-scheme: dark;
  --background: #0a0a0a;
  --foreground: #fafafa;
  --card: #161616;
  --card-foreground: #fafafa;
  --popover: #161616;
  --popover-foreground: #fafafa;
  --primary: #e8b14c;
  --primary-foreground: #1c1305;
  --secondary: #262626;
  --secondary-foreground: #fafafa;
  --accent: #262626;
  --accent-foreground: #fafafa;
  --muted: #262626;
  --muted-foreground: #a3a3a3;
  --destructive: #ff6b6b;
  --destructive-foreground: #0a0a0a;
  --success: #3ddc84;
  --success-foreground: #0a0a0a;
  --border: rgba(255, 255, 255, 0.1);
  --input: rgba(255, 255, 255, 0.12);
  --ring: #e8b14c;
  --chart-1: #e8b14c;
  --chart-2: #4ba3ff;
  --chart-3: #2d7dd2;
  --chart-4: #737373;
  --chart-5: #a3a3a3;
  --sidebar: #111111;
  --sidebar-foreground: #fafafa;
  --sidebar-primary: #e8b14c;
  --sidebar-primary-foreground: #1c1305;
  --sidebar-accent: #262626;
  --sidebar-accent-foreground: #fafafa;
  --sidebar-border: rgba(255, 255, 255, 0.1);
  --sidebar-ring: #e8b14c;
}
```

4. Keep the existing `@theme inline { ... }` block exactly as-is (it already maps semantic tokens to Tailwind color utilities, including the `--color-muted-token` alias that protects the raw `--color-muted`). Add these two lines inside it (font utilities for `font-sans` / `font-mono`):

```css
  --font-sans: var(--font-body);
  --default-font-family: var(--font-body);
```

- [ ] **Step 2: Neutralize base styles (keep landing utilities)**

Still in `globals.css`:

1. Replace `* { border-color: var(--color-line); }` with:

```css
* {
  border-color: var(--border);
}
```

2. Replace the `body { ... }` block with:

```css
body {
  background: var(--background);
  color: var(--foreground);
  font-family: var(--font-body);
  overflow-x: hidden;
}
```

3. Replace `::selection` and `:focus-visible` blocks with:

```css
::selection {
  background: var(--primary);
  color: var(--primary-foreground);
}

:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
  border-radius: 4px;
}
```

4. Replace the scrollbar block with token-driven colors:

```css
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: 999px;
}
::-webkit-scrollbar-thumb:hover { background: var(--muted-foreground); }
```

5. Do NOT touch: `.bg-aurora`, `.text-gradient`, `.text-gradient-lapis`, `.hairline`, `.glass`, `.card-pro`, `.card-glass`, `.glow`, `.btn-glow`, `.eyebrow`, reduced-motion block — landing needs them.

- [ ] **Step 3: Verify build compiles**

Run: `cd apps/web && bun run build`
Expected: build succeeds (pages may look light now — fine, ThemeProvider comes in Task 2).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/globals.css
git commit -m "feat(web): Replyra Clean neutral light/dark tokens, keep landing palette"
```

---

### Task 2: ThemeProvider, pinned-dark landing/auth, root layout

**Files:**
- Create: `apps/web/src/components/layout/ThemeProvider.tsx`
- Modify: `apps/web/src/app/layout.tsx`
- Modify: `apps/web/src/app/[locale]/page.tsx`
- Modify: `apps/web/src/app/[locale]/(auth)/layout.tsx`

**Interfaces:**
- Consumes: tokens from Task 1 (`.dark` class scope).
- Produces: `<ThemeProvider>` (client wrapper around next-themes, `attribute="class"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`); landing + auth subtree pinned with `dark` class; `CursorGlow` and `.bg-aurora` moved off the root layout into the landing page.

- [ ] **Step 1: Create ThemeProvider**

`apps/web/src/components/layout/ThemeProvider.tsx`:

```tsx
"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

export default function ThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
```

- [ ] **Step 2: Rewire root layout**

In `apps/web/src/app/layout.tsx`:
- Remove the `CursorGlow` import and usage, and the `.bg-aurora` wrapper div.
- Wrap children with `ThemeProvider`.

New body of `RootLayout` (font consts and `metadata` stay untouched — Space Grotesk remains loaded for the landing):

```tsx
import ThemeProvider from "@/components/layout/ThemeProvider";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="uz" suppressHydrationWarning>
      <body className={`${display.variable} ${body.variable} ${mono.variable}`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
```

- [ ] **Step 3: Pin landing dark**

In `apps/web/src/app/[locale]/page.tsx`, add the import `import CursorGlow from "@/components/ui/CursorGlow";` and wrap the page return in a pinned-dark aurora div. Find the `return (` of `HomePage` and wrap the existing JSX:

```tsx
  return (
    <div className="dark bg-aurora bg-background text-foreground">
      <CursorGlow />
      {/* ...existing Nav / sections / Footer exactly as before... */}
    </div>
  );
```

(If the existing return already has a single wrapper element, add `dark bg-aurora bg-background text-foreground` classes to it instead of introducing a new div.)

- [ ] **Step 4: Pin auth dark**

In `apps/web/src/app/[locale]/(auth)/layout.tsx`, add the same pinned classes to the root div:

```tsx
    <div className="dark bg-background text-foreground min-h-screen grid lg:grid-cols-2">
```

- [ ] **Step 5: Verify**

Run: `cd apps/web && bun run build`
Expected: PASS.
Then `bun run dev` (or the repo's dev command), open `http://localhost:3000` — landing looks unchanged (dark, aurora); open `/ru/app/dashboard` — app renders in light/dark per system.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/layout/ThemeProvider.tsx apps/web/src/app/layout.tsx "apps/web/src/app/[locale]/page.tsx" "apps/web/src/app/[locale]/(auth)/layout.tsx"
git commit -m "feat(web): next-themes provider; pin landing and auth to dark"
```

---

### Task 3: ThemeToggle component + Card variant cleanup

**Files:**
- Create: `apps/web/src/components/app/ThemeToggle.tsx`
- Modify: `apps/web/src/components/ui/card.tsx`

**Interfaces:**
- Produces: `<ThemeToggle />` client component (light/dark/system dropdown) used by Task 8 topbar; `Card` variants `glass` and `pro` become aliases of `default` so every existing `variant="glass"` in app scope auto-neutralizes.

- [ ] **Step 1: Create ThemeToggle**

`apps/web/src/components/app/ThemeToggle.tsx`:

```tsx
"use client";

import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function ThemeToggle() {
  const { setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8">
          <Sun className="size-4 dark:hidden" />
          <Moon className="hidden size-4 dark:block" />
          <span className="sr-only">Theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setTheme("light")}>Light</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>Dark</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>System</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

(Check `components/ui/button.tsx` for the exact `size` prop values; if there is no `icon` size, use `className="h-8 w-8 p-0"`.)

- [ ] **Step 2: Neutralize Card variants**

In `apps/web/src/components/ui/card.tsx`, replace `cardVariants` so all variants render the clean card (aliases kept so call sites compile):

```tsx
const cardVariants = cva("flex flex-col gap-6", {
  variants: {
    variant: {
      default:
        "bg-card text-card-foreground rounded-xl border py-6 shadow-xs",
      pro: "bg-card text-card-foreground rounded-xl border py-6 shadow-xs",
      glass: "bg-card text-card-foreground rounded-xl border py-6 shadow-xs",
    },
  },
  defaultVariants: { variant: "default" },
});
```

Note: `variant="glass"` call sites previously had no `py-6` (the `.card-glass` class had its own padding). After this change glass cards get `py-6` — that is the desired clean look; individual paddings get adjusted in the component tasks below.

- [ ] **Step 3: Verify**

Run: `cd apps/web && bun run build`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/app/ThemeToggle.tsx apps/web/src/components/ui/card.tsx
git commit -m "feat(web): theme toggle; neutralize card variants"
```

---

### Task 4: API — channel breakdown, recent conversations, trend endpoint

**Files:**
- Modify: `apps/api/src/services/metrics.ts`
- Modify: `apps/api/src/modules/metrics/index.ts`
- Test: `apps/api/tests/metrics.test.ts`

**Interfaces:**
- Produces:
  - `getChannelBreakdown(workspaceId: string, days = 30): Promise<{ channel: string; count: number }[]>`
  - `getRecentConversations(workspaceId: string, limit = 8): Promise<RecentConversation[]>` where `RecentConversation = { id: string; contactName: string | null; channel: string; agentName: string; status: string; lastMessageAt: string }`
  - `GET /metrics/overview` response gains `channels` and `recentConversations`; trend switches from 14 to 30 days.
  - New `GET /metrics/trend?days=7|30|90` → `{ trend: { day: string; count: number }[] }` (default 30, invalid values clamp to 30).

- [ ] **Step 1: Write failing tests**

Append to `apps/api/tests/metrics.test.ts` (uses the existing `cookie` from `beforeAll`):

```ts
test("GET /metrics/overview includes channels and recentConversations", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`, {
    headers: { cookie },
  });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(Array.isArray(data.channels)).toBe(true);
  expect(Array.isArray(data.recentConversations)).toBe(true);
  expect(data.trend.length).toBe(30);
});

test("GET /metrics/trend returns zero-filled series for requested window", async () => {
  const res = await fetch(`${API_URL}/metrics/trend?days=7`, {
    headers: { cookie },
  });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data.trend.length).toBe(7);
});

test("GET /metrics/trend clamps invalid days to 30", async () => {
  const res = await fetch(`${API_URL}/metrics/trend?days=9999`, {
    headers: { cookie },
  });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data.trend.length).toBe(30);
});

test("GET /metrics/trend requires auth", async () => {
  const res = await fetch(`${API_URL}/metrics/trend`);
  expect(res.status).toBe(401);
});
```

Also UPDATE the existing test `"GET /metrics/overview returns the overview shape for a fresh workspace"`: change `expect(data.trend.length).toBe(14);` to `expect(data.trend.length).toBe(30);`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/api && bun test tests/metrics.test.ts`
Expected: new tests FAIL (missing fields / 404 on /metrics/trend). Follow the repo's existing convention for running API tests (if they require a running API instance, start it the same way the other test files expect).

- [ ] **Step 3: Implement service functions**

Append to `apps/api/src/services/metrics.ts`:

```ts
/** Conversation counts per channel over the last `days`, highest first. */
export async function getChannelBreakdown(
  workspaceId: string,
  days = 30,
): Promise<{ channel: string; count: number }[]> {
  const rows = await db.execute(sql`
    select channel, count(*)::int as count
    from conversations
    where workspace_id = ${workspaceId}
      and started_at >= now() - (${days} || ' days')::interval
    group by channel
    order by count desc
  `);
  return rows as unknown as { channel: string; count: number }[];
}

export type RecentConversation = {
  id: string;
  contactName: string | null;
  channel: string;
  agentName: string;
  status: string;
  lastMessageAt: string;
};

/** Latest conversations with their agent name, newest activity first. */
export async function getRecentConversations(
  workspaceId: string,
  limit = 8,
): Promise<RecentConversation[]> {
  const rows = await db
    .select({
      id: schema.conversations.id,
      contactName: schema.conversations.contactName,
      channel: schema.conversations.channel,
      agentName: schema.agents.name,
      status: schema.conversations.status,
      lastMessageAt: schema.conversations.lastMessageAt,
    })
    .from(schema.conversations)
    .innerJoin(
      schema.agents,
      eq(schema.agents.id, schema.conversations.agentId),
    )
    .where(eq(schema.conversations.workspaceId, workspaceId))
    .orderBy(desc(schema.conversations.lastMessageAt))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    lastMessageAt: r.lastMessageAt.toISOString(),
  }));
}
```

(`eq`, `desc`, `sql`, `db`, `schema` are already imported at the top of the file.)

- [ ] **Step 4: Extend the module**

Rewrite `apps/api/src/modules/metrics/index.ts`:

```ts
import { Elysia, t } from "elysia";
import { authPlugin } from "../auth/plugin";
import { requireUserWorkspace } from "../../services/workspace";
import {
  getKpiCounts,
  pctDelta,
  getAvgResponseLatencySec,
  getConversationTrend,
  getRecentActivity,
  getChannelBreakdown,
  getRecentConversations,
  type RecentConversation,
} from "../../services/metrics";

/**
 * Tiny in-memory cache: metrics are aggregate counts that change slowly, but
 * the Supabase link is ~1.3s per call. Cache per-workspace for 30s so repeated
 * dashboard loads / tab switches are instant. Keys: workspaceId (overview) or
 * `${workspaceId}:trend:${days}`. Not shared across processes — fine for a
 * single API instance (dev / small prod).
 */
const CACHE_TTL_MS = 30_000;

const TREND_WINDOWS = [7, 30, 90] as const;
type TrendWindow = (typeof TREND_WINDOWS)[number];

function parseTrendDays(raw: string | undefined): TrendWindow {
  const n = Number(raw);
  return (TREND_WINDOWS as readonly number[]).includes(n)
    ? (n as TrendWindow)
    : 30;
}

type OverviewData = {
  kpis: {
    chats: number;
    contacts: number;
    activeAgents: number;
    avgLatencySec: number | null;
    deltas: { chats: number };
  };
  trend: { day: string; count: number }[];
  channels: { channel: string; count: number }[];
  activity: {
    type: string;
    label: string;
    at: string;
    channel?: string;
  }[];
  recentConversations: RecentConversation[];
};
const cache = new Map<
  string,
  { at: number; data: OverviewData | { trend: { day: string; count: number }[] } }
>();

const trendSchema = t.Array(t.Object({ day: t.String(), count: t.Number() }));

export const metricsModule = new Elysia({ prefix: "/metrics", tags: ["metrics"] })
  .use(authPlugin)
  .get(
    "/overview",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id);

      const hit = cache.get(ws.id);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return hit.data as OverviewData;
      }

      const [kpis, avgLatencySec, trend, channels, activity, recentConversations] =
        await Promise.all([
          getKpiCounts(ws.id),
          getAvgResponseLatencySec(ws.id, 14),
          getConversationTrend(ws.id, 30),
          getChannelBreakdown(ws.id, 30),
          getRecentActivity(ws.id, 8),
          getRecentConversations(ws.id, 8),
        ]);
      const data: OverviewData = {
        kpis: {
          chats: kpis.chats,
          contacts: kpis.contacts,
          activeAgents: kpis.activeAgents,
          avgLatencySec,
          deltas: { chats: pctDelta(kpis.chatsCur, kpis.chatsPrev) },
        },
        trend,
        channels,
        activity,
        recentConversations,
      };
      cache.set(ws.id, { at: Date.now(), data });
      return data;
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
        trend: trendSchema,
        channels: t.Array(t.Object({ channel: t.String(), count: t.Number() })),
        activity: t.Array(
          t.Object({
            type: t.String(),
            label: t.String(),
            at: t.String(),
            channel: t.Optional(t.String()),
          }),
        ),
        recentConversations: t.Array(
          t.Object({
            id: t.String(),
            contactName: t.Union([t.String(), t.Null()]),
            channel: t.String(),
            agentName: t.String(),
            status: t.String(),
            lastMessageAt: t.String(),
          }),
        ),
      }),
    },
  )
  .get(
    "/trend",
    async ({ user, query }) => {
      const ws = await requireUserWorkspace(user.id);
      const days = parseTrendDays(query.days);

      const key = `${ws.id}:trend:${days}`;
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return hit.data as { trend: { day: string; count: number }[] };
      }

      const trend = await getConversationTrend(ws.id, days);
      const data = { trend };
      cache.set(key, { at: Date.now(), data });
      return data;
    },
    {
      auth: true,
      query: t.Object({ days: t.Optional(t.String()) }),
      response: t.Object({ trend: trendSchema }),
    },
  );
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd apps/api && bun test tests/metrics.test.ts`
Expected: PASS (all, including updated 30-day assertion).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/services/metrics.ts apps/api/src/modules/metrics/index.ts apps/api/tests/metrics.test.ts
git commit -m "feat(api): channel breakdown, recent conversations, parameterized trend endpoint"
```

---

### Task 5: i18n keys for the new dashboard

**Files:**
- Modify: `apps/web/messages/en.json`
- Modify: `apps/web/messages/ru.json`
- Modify: `apps/web/messages/uz.json`

**Interfaces:**
- Produces: keys under `dashboard.*` and `topbar.*` consumed by Tasks 6–9. Key names (exact): `dashboard.insights.{up,down,flat,latency}`, `dashboard.chart.{title,d7,d30,d90}`, `dashboard.channels.{title,empty,web,telegram,instagram,whatsapp}`, `dashboard.recent.{title,contact,channel,agent,status,time,empty,viewAll}`, `topbar.{quickCreate,newAgent,uploadDoc,connectChannel,theme}`.

- [ ] **Step 1: Add keys to ru.json**

Inside the existing `"dashboard"` object add (keep existing keys):

```json
"insights": {
  "up": "Рост за последние 14 дней",
  "down": "Снижение — нужно внимание",
  "flat": "Без изменений за период",
  "latency": "Среднее время ответа агента"
},
"chart": {
  "title": "Диалоги",
  "d7": "7 дней",
  "d30": "30 дней",
  "d90": "3 месяца"
},
"channels": {
  "title": "Каналы",
  "empty": "Пока нет диалогов",
  "web": "Виджет на сайте",
  "telegram": "Telegram",
  "instagram": "Instagram",
  "whatsapp": "WhatsApp"
},
"recent": {
  "title": "Последние диалоги",
  "contact": "Контакт",
  "channel": "Канал",
  "agent": "Агент",
  "status": "Статус",
  "time": "Активность",
  "empty": "Диалогов пока нет",
  "viewAll": "Все диалоги"
}
```

Inside `"topbar"` add:

```json
"quickCreate": "Создать",
"newAgent": "Новый агент",
"uploadDoc": "Загрузить документ",
"connectChannel": "Подключить канал",
"theme": "Тема"
```

- [ ] **Step 2: Add the same keys to en.json**

```json
"insights": {
  "up": "Trending up over the last 14 days",
  "down": "Trending down — needs attention",
  "flat": "No change this period",
  "latency": "Average agent response time"
},
"chart": {
  "title": "Conversations",
  "d7": "7 days",
  "d30": "30 days",
  "d90": "3 months"
},
"channels": {
  "title": "Channels",
  "empty": "No conversations yet",
  "web": "Website widget",
  "telegram": "Telegram",
  "instagram": "Instagram",
  "whatsapp": "WhatsApp"
},
"recent": {
  "title": "Recent conversations",
  "contact": "Contact",
  "channel": "Channel",
  "agent": "Agent",
  "status": "Status",
  "time": "Activity",
  "empty": "No conversations yet",
  "viewAll": "View all"
}
```

topbar: `"quickCreate": "Create"`, `"newAgent": "New agent"`, `"uploadDoc": "Upload document"`, `"connectChannel": "Connect channel"`, `"theme": "Theme"`.

- [ ] **Step 3: Add the same keys to uz.json**

```json
"insights": {
  "up": "Oxirgi 14 kunda o'sish",
  "down": "Pasayish — e'tibor kerak",
  "flat": "Bu davrda o'zgarish yo'q",
  "latency": "Agentning o'rtacha javob vaqti"
},
"chart": {
  "title": "Suhbatlar",
  "d7": "7 kun",
  "d30": "30 kun",
  "d90": "3 oy"
},
"channels": {
  "title": "Kanallar",
  "empty": "Hozircha suhbatlar yo'q",
  "web": "Sayt vidjeti",
  "telegram": "Telegram",
  "instagram": "Instagram",
  "whatsapp": "WhatsApp"
},
"recent": {
  "title": "Oxirgi suhbatlar",
  "contact": "Kontakt",
  "channel": "Kanal",
  "agent": "Agent",
  "status": "Holat",
  "time": "Faollik",
  "empty": "Hozircha suhbatlar yo'q",
  "viewAll": "Barcha suhbatlar"
}
```

topbar: `"quickCreate": "Yaratish"`, `"newAgent": "Yangi agent"`, `"uploadDoc": "Hujjat yuklash"`, `"connectChannel": "Kanal ulash"`, `"theme": "Mavzu"`.

- [ ] **Step 4: Validate JSON**

Run: `python3 -c "import json;[json.load(open(f'apps/web/messages/{l}.json')) for l in ('en','ru','uz')];print('ok')"`
Expected: `ok`

- [ ] **Step 5: Commit**

```bash
git add apps/web/messages/en.json apps/web/messages/ru.json apps/web/messages/uz.json
git commit -m "feat(web): i18n keys for clean dashboard widgets"
```

---

### Task 6: KpiCard rewrite (badge + insight, no sparkline)

**Files:**
- Modify: `apps/web/src/components/app/KpiCard.tsx`

**Interfaces:**
- Produces: `KpiCard({ label, value, delta?, deltaGoodWhenUp?, insight })` — no more `series`/`icon` props. Consumed by Task 9 dashboard page.

- [ ] **Step 1: Rewrite the component**

Replace `apps/web/src/components/app/KpiCard.tsx` entirely:

```tsx
import { TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function KpiCard({
  label,
  value,
  delta,
  deltaGoodWhenUp = true,
  insight,
}: {
  label: string;
  value: string;
  delta?: number;
  deltaGoodWhenUp?: boolean;
  insight: string;
}) {
  const up = (delta ?? 0) >= 0;
  const good = up === deltaGoodWhenUp;
  const TrendIcon = up ? TrendingUp : TrendingDown;

  return (
    <Card className="gap-2 py-5">
      <CardHeader className="relative">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="font-mono text-3xl font-semibold tabular-nums">
          {value}
        </CardTitle>
        {delta !== undefined && (
          <Badge
            variant="outline"
            className={cn(
              "absolute right-6 top-0 gap-1 font-mono text-xs tabular-nums",
              good ? "text-success" : "text-destructive",
            )}
          >
            <TrendIcon className="size-3" />
            {up ? "+" : "−"}
            {Math.abs(delta)}%
          </Badge>
        )}
      </CardHeader>
      <CardFooter>
        <p className="text-xs text-muted-foreground">{insight}</p>
      </CardFooter>
    </Card>
  );
}
```

(Check `components/ui/badge.tsx` supports `variant="outline"`; if not, use `className="border bg-transparent"`.)

- [ ] **Step 2: Verify compile**

Run: `cd apps/web && bun x tsc --noEmit 2>&1 | head -20`
Expected: errors ONLY in `dashboard/page.tsx` about removed `series`/`icon` props (fixed in Task 9). No errors inside KpiCard itself.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/app/KpiCard.tsx
git commit -m "feat(web): clean KPI card with trend badge and insight line"
```

---

### Task 7: DashboardChart with period toggle + ChannelsCard

**Files:**
- Create: `apps/web/src/components/app/DashboardChart.tsx`
- Create: `apps/web/src/components/app/ChannelsCard.tsx`
- Delete: `apps/web/src/components/app/TrendChart.tsx` (in Task 9, after the page stops importing it)

**Interfaces:**
- Consumes: `GET /metrics/trend?days=` from Task 4 via the Eden client `api` from `@/lib/api`; i18n keys `dashboard.chart.*`, `dashboard.channels.*` from Task 5.
- Produces: `DashboardChart({ initialData })` where `initialData: { day: string; count: number }[]` (30-day series from overview); `ChannelsCard({ title, emptyLabel, channels, labels })` where `channels: { channel: string; count: number }[]` and `labels: Record<string, string>`.

- [ ] **Step 1: Create DashboardChart**

`apps/web/src/components/app/DashboardChart.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

export default function DashboardChart({
  initialData,
}: {
  initialData: { day: string; count: number }[];
}) {
  const t = useTranslations("dashboard.chart");
  const [range, setRange] = useState<Range>(30);
  const [data, setData] = useState(initialData);
  const [isPending, startTransition] = useTransition();

  function selectRange(days: Range) {
    setRange(days);
    if (days === 30) {
      setData(initialData);
      return;
    }
    startTransition(async () => {
      const { data: res } = await api.metrics.trend.get({
        query: { days: String(days) },
      });
      if (res) setData(res.trend);
    });
  }

  const chartData = data.map((d) => ({ ...d, label: String(d.day).slice(5) }));
  const rangeLabel: Record<Range, string> = {
    7: t("d7"),
    30: t("d30"),
    90: t("d90"),
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <div className="flex rounded-lg border p-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => selectRange(r)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs transition-colors",
                r === range
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {rangeLabel[r]}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <div className={cn("h-64 w-full", isPending && "opacity-60")}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 8, right: 8, bottom: 0, left: -20 }}
            >
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="label"
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={32}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: "calc(var(--radius) - 2px)",
                  color: "var(--popover-foreground)",
                  fontSize: 12,
                }}
                labelStyle={{ color: "var(--muted-foreground)" }}
              />
              <Area
                type="monotone"
                dataKey="count"
                stroke="var(--chart-1)"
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

- [ ] **Step 2: Create ChannelsCard**

`apps/web/src/components/app/ChannelsCard.tsx` (server component — no client hooks):

```tsx
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function ChannelsCard({
  title,
  emptyLabel,
  channels,
  labels,
}: {
  title: string;
  emptyLabel: string;
  channels: { channel: string; count: number }[];
  labels: Record<string, string>;
}) {
  const total = channels.reduce((s, c) => s + c.count, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </p>
        ) : (
          <div className="space-y-3">
            {channels.map((c) => {
              const pct = Math.round((c.count / total) * 100);
              return (
                <div key={c.channel}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span>{labels[c.channel] ?? c.channel}</span>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {c.count} · {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
```

Note: `bg-muted` maps to the raw palette token (`--color-muted-token` alias quirk) — if the bar track renders wrong, use `bg-accent` instead.

- [ ] **Step 3: Verify compile**

Run: `cd apps/web && bun x tsc --noEmit 2>&1 | head -20`
Expected: no NEW errors from these two files (page errors from Task 6 may persist until Task 9). If `api.metrics.trend` is missing on the Eden type, rebuild the API types first (`cd apps/api && bun run build` or restart TS server) — the route was added in Task 4.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/app/DashboardChart.tsx apps/web/src/components/app/ChannelsCard.tsx
git commit -m "feat(web): dashboard chart with period toggle and channels card"
```

---

### Task 8: RecentConversations table + ActivityFeed cleanup + shell (topbar/sidebar)

**Files:**
- Create: `apps/web/src/components/app/RecentConversations.tsx`
- Modify: `apps/web/src/components/app/ActivityFeed.tsx`
- Modify: `apps/web/src/components/app/AppTopbar.tsx`
- Modify: `apps/web/src/components/app/AppSidebar.tsx`

**Interfaces:**
- Consumes: `recentConversations` shape from Task 4; i18n keys `dashboard.recent.*`, `topbar.*` from Task 5; `ThemeToggle` from Task 3.
- Produces: `RecentConversations({ title, viewAllLabel, emptyLabel, columns, items, formatTime })` where `items: { id: string; contactName: string | null; channel: string; agentName: string; status: string; lastMessageAt: string }[]` and `columns: { contact: string; channel: string; agent: string; status: string; time: string }`.

- [ ] **Step 1: Create RecentConversations**

`apps/web/src/components/app/RecentConversations.tsx` (server component):

```tsx
import { Link } from "@/i18n/routing";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Item = {
  id: string;
  contactName: string | null;
  channel: string;
  agentName: string;
  status: string;
  lastMessageAt: string;
};

export default function RecentConversations({
  title,
  viewAllLabel,
  emptyLabel,
  columns,
  items,
  formatTime,
}: {
  title: string;
  viewAllLabel: string;
  emptyLabel: string;
  columns: { contact: string; channel: string; agent: string; status: string; time: string };
  items: Item[];
  formatTime: (iso: string) => string;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-base">{title}</CardTitle>
        <Link
          href="/app/conversations"
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          {viewAllLabel} →
        </Link>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{columns.contact}</TableHead>
                <TableHead>{columns.channel}</TableHead>
                <TableHead className="hidden sm:table-cell">{columns.agent}</TableHead>
                <TableHead className="hidden sm:table-cell">{columns.status}</TableHead>
                <TableHead className="text-right">{columns.time}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    {c.contactName ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="capitalize">
                      {c.channel}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {c.agentName}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge
                      variant="outline"
                      className={
                        c.status === "active" ? "text-success" : "text-muted-foreground"
                      }
                    >
                      {c.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">
                    {formatTime(c.lastMessageAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Clean ActivityFeed**

In `apps/web/src/components/app/ActivityFeed.tsx`, replace the item row (`<div ... className="flex items-center gap-4 border-b ...">` and the dot `<span>`) with token-clean styles — remove glow shadows and `hover:bg-white/[0.02]`:

```tsx
              <div
                key={`${a.type}-${a.at}-${i}`}
                className="-mx-2 flex items-center gap-3 rounded-lg border-b border-border px-2 py-3 transition-colors last:border-0 hover:bg-accent/50"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    a.type === "conversationStarted" ? "bg-chart-2" : "bg-primary"
                  }`}
                />
                <span className="flex-1 text-sm">{render(a)}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatTime(a.at)}
                </span>
              </div>
```

Also change `<Card variant="glass">` to `<Card>`.

- [ ] **Step 3: Rebuild AppTopbar**

Replace `apps/web/src/components/app/AppTopbar.tsx`:

```tsx
"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";
import ThemeToggle from "@/components/app/ThemeToggle";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, Upload, Plug, Bot } from "lucide-react";

export default function AppTopbar() {
  const t = useTranslations("topbar");

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-sm">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-5" />

      <div className="flex-1" />

      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" className="gap-1.5">
              <Plus className="size-4" />
              <span className="hidden sm:inline">{t("quickCreate")}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href="/app/agents/new">
                <Bot className="size-4" /> {t("newAgent")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/knowledge">
                <Upload className="size-4" /> {t("uploadDoc")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/integrations">
                <Plug className="size-4" /> {t("connectChannel")}
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <ThemeToggle />
        <LocaleSwitcher />
      </div>
    </header>
  );
}
```

(Check `button.tsx` for exact `size="sm"` support; adjust if the API differs.)

- [ ] **Step 4: Clean AppSidebar decorations**

In `apps/web/src/components/app/AppSidebar.tsx`:

1. Logo label: replace

```tsx
<span className="font-[var(--font-display)] text-lg font-bold text-sidebar-foreground">
```

with

```tsx
<span className="text-lg font-semibold text-sidebar-foreground">
```

2. User avatar: replace the gradient span with

```tsx
<span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
```

3. Footer settings button: remove `className="transition-all duration-300 hover:bg-white/[0.03]"` (leave `size="lg" asChild` only).

4. Logout error box: replace hardcoded `#ff6b6b` classes with

```tsx
className="mt-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-xs text-destructive group-data-[collapsible=icon]:hidden"
```

- [ ] **Step 5: Verify compile**

Run: `cd apps/web && bun x tsc --noEmit 2>&1 | head -20`
Expected: only the known `dashboard/page.tsx` errors remain (fixed next task).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/app/RecentConversations.tsx apps/web/src/components/app/ActivityFeed.tsx apps/web/src/components/app/AppTopbar.tsx apps/web/src/components/app/AppSidebar.tsx
git commit -m "feat(web): recent conversations table, clean shell topbar/sidebar"
```

---

### Task 9: Dashboard page assembly

**Files:**
- Modify: `apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx`
- Delete: `apps/web/src/components/app/TrendChart.tsx`

**Interfaces:**
- Consumes: everything from Tasks 4–8.

- [ ] **Step 1: Rewrite the page**

Replace `apps/web/src/app/[locale]/(app)/app/dashboard/page.tsx`:

```tsx
import { getTranslations, setRequestLocale, getFormatter } from "next-intl/server";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import PageHeader from "@/components/app/PageHeader";
import EmptyState from "@/components/app/EmptyState";
import KpiCard from "@/components/app/KpiCard";
import DashboardChart from "@/components/app/DashboardChart";
import ChannelsCard from "@/components/app/ChannelsCard";
import ActivityFeed from "@/components/app/ActivityFeed";
import RecentConversations from "@/components/app/RecentConversations";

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
  const tc = await getTranslations("common");
  const format = await getFormatter();

  const api = await serverApi();
  const { data, error } = await api.metrics.overview.get();
  if (error) {
    // Only auth failures go to login; anything else is an API problem.
    // Number() cast: Eden's per-route error union only statically includes
    // codes from the auth macro/validation (401 | 422) here, not the 403
    // NO_WORKSPACE case produced by the API's generic onError handler.
    const status = Number(error.status);
    if (status === 401 || status === 403) {
      redirect(`/${locale}/login`);
    }
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("welcome", { name: user.name ?? "" })}
          subtitle={t("subtitle")}
        />
        <EmptyState title={tc("loadError")} />
      </div>
    );
  }

  const { kpis, trend, channels, activity, recentConversations } = data;
  const fmtLatency = kpis.avgLatencySec == null ? "—" : `${kpis.avgLatencySec}s`;
  const chatsInsight =
    kpis.deltas.chats > 0
      ? t("insights.up")
      : kpis.deltas.chats < 0
        ? t("insights.down")
        : t("insights.flat");

  const channelLabels: Record<string, string> = {
    web: t("channels.web"),
    telegram: t("channels.telegram"),
    instagram: t("channels.instagram"),
    whatsapp: t("channels.whatsapp"),
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("welcome", { name: user.name ?? "" })}
        subtitle={t("subtitle")}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label={t("stats.chats")}
          value={String(kpis.chats)}
          delta={kpis.deltas.chats}
          insight={chatsInsight}
        />
        <KpiCard
          label={t("stats.leads")}
          value={String(kpis.contacts)}
          insight={t("insights.flat")}
        />
        <KpiCard
          label={t("stats.agents")}
          value={String(kpis.activeAgents)}
          insight={t("insights.flat")}
        />
        <KpiCard
          label={t("stats.response")}
          value={fmtLatency}
          deltaGoodWhenUp={false}
          insight={t("insights.latency")}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DashboardChart initialData={trend} />
        </div>
        <div className="space-y-4">
          <ChannelsCard
            title={t("channels.title")}
            emptyLabel={t("channels.empty")}
            channels={channels}
            labels={channelLabels}
          />
          <ActivityFeed
            title={t("recentActivity")}
            emptyLabel={t("activity.emptyActivity")}
            items={activity}
            formatTime={(iso) => format.relativeTime(new Date(iso))}
            render={(a) =>
              a.type === "agentCreated"
                ? t("activity.agentCreated", { name: a.label })
                : a.type === "docUploaded"
                  ? t("activity.docUploaded", { name: a.label })
                  : t("activity.conversationStarted", {
                      name: a.label || a.channel || "",
                    })
            }
          />
        </div>
      </div>

      <RecentConversations
        title={t("recent.title")}
        viewAllLabel={t("recent.viewAll")}
        emptyLabel={t("recent.empty")}
        columns={{
          contact: t("recent.contact"),
          channel: t("recent.channel"),
          agent: t("recent.agent"),
          status: t("recent.status"),
          time: t("recent.time"),
        }}
        items={recentConversations}
        formatTime={(iso) => format.relativeTime(new Date(iso))}
      />
    </div>
  );
}
```

- [ ] **Step 2: Delete TrendChart**

```bash
rm apps/web/src/components/app/TrendChart.tsx
grep -rn "TrendChart" apps/web/src || echo "no references"
```

Expected: `no references`.

- [ ] **Step 3: Verify**

Run: `cd apps/web && bun x tsc --noEmit && bun run build`
Expected: PASS, zero type errors.

- [ ] **Step 4: Commit**

```bash
git add -A apps/web/src
git commit -m "feat(web): assemble clean dashboard — KPIs, chart, channels, recent conversations"
```

---

### Task 10: App-scope decorative-class sweep

**Files:**
- Modify: `apps/web/src/components/app/{PageHeader,EmptyState,StatCard,AgentCard,AgentForm,KnowledgeManager,BillingManager,Playground,FlowEditor,TelegramConnect,InstagramConnect,WhatsAppConnect,Bitrix24Connect,DemoBadge}.tsx` (whichever contain the patterns)
- Modify: `apps/web/src/app/[locale]/(app)/app/{settings,analytics,crm,integrations,conversations}/page.tsx` (same rule)

**Interfaces:**
- Consumes: tokens from Task 1. No API changes.

- [ ] **Step 1: Find all offenders in app scope**

```bash
grep -rn --include="*.tsx" -E "card-glass|card-pro|bg-aurora|btn-glow|text-gradient|\bglow\b|font-\[var\(--font-display\)\]|--color-silk|--color-muted\)|--color-gold|--color-lapis|--color-ink|bg-white/\[0\.0|#ff6b6b|#3ddc84|eyebrow" apps/web/src/components/app "apps/web/src/app/[locale]/(app)"
```

- [ ] **Step 2: Apply the mapping to every hit**

Mechanical replacements (app scope ONLY — never touch `components/sections`, `components/layout/{Nav,Footer}`, `components/ui/{MarketingButton,SectionHeading,Reveal,CursorGlow,Container}`, auth pages):

| Old | New |
|---|---|
| `card-glass` / `card-pro` (as className) | `rounded-xl border bg-card shadow-xs` |
| `variant="glass"` / `variant="pro"` on `<Card>` | remove the prop |
| `font-[var(--font-display)]` | remove (Inter default); keep `font-semibold`/`font-bold` |
| `text-[var(--color-silk)]` | `text-foreground` |
| `text-[var(--color-muted)]` | `text-muted-foreground` |
| `text-[var(--color-gold)]` / gold hover accents | `text-primary` |
| `bg-white/[0.02]`..`[0.04]` (hover surfaces) | `bg-accent/50` (hover: `hover:bg-accent`) |
| `border-[var(--color-line)]` | `border-border` (or just `border`) |
| `.glow`, `shadow-[0_0_...]` glow shadows, `btn-glow` | remove |
| `.eyebrow` usage | `text-xs uppercase tracking-widest text-muted-foreground` |
| `text-gradient` / `text-gradient-lapis` | `text-foreground` |
| `#ff6b6b` literals | `destructive` token classes |
| `#3ddc84` literals | `success` token classes |
| `bg-[var(--color-ink*)]` | `bg-card` or `bg-background` by context |
| lapis gradients on avatars/chips | `bg-primary/15 text-primary` |

Judgment calls: preserve each component's layout and spacing; only swap colors/decor. When a color choice is ambiguous, pick the closest semantic token.

- [ ] **Step 3: Verify no offenders remain in app scope**

Re-run the grep from Step 1.
Expected: zero hits in `components/app` and `(app)` routes (hits in landing/auth scope are fine and expected elsewhere).

- [ ] **Step 4: Build**

Run: `cd apps/web && bun x tsc --noEmit && bun run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A apps/web/src
git commit -m "refactor(web): sweep DAVRA decorative classes from app scope"
```

---

### Task 11: Visual verification (light + dark) and fixes

**Files:**
- None planned (fix-ups only if screenshots reveal breakage)

- [ ] **Step 1: Start dev servers**

Start API and web dev servers per repo convention (e.g. `bun run dev` at root or in `apps/api` + `apps/web`). Confirm `http://localhost:3000` responds.

- [ ] **Step 2: Screenshot matrix via chrome-attach MCP**

For each of: `/ru/app/dashboard`, `/ru/app/agents`, `/ru/app/settings`, `/ru` (landing), `/ru/login`:
1. Navigate, screenshot (light).
2. Toggle dark via the new ThemeToggle (dashboard only needs both), screenshot (dark).

Checklist per screenshot:
- Dashboard: KPI badges render, chart toggle switches 7d/30d/90d, channels bars visible, table readable, no glass/glow remnants.
- Landing `/ru`: IDENTICAL to before this work — dark, aurora, gradients intact.
- Login: still dark.
- Contrast: text on gold primary buttons readable in both themes.

- [ ] **Step 3: Fix anything broken, re-screenshot**

Apply minimal fixes; keep to the token system.

- [ ] **Step 4: Final gate**

```bash
cd apps/web && bun x tsc --noEmit && bun run build
cd ../../apps/api && bun test tests/metrics.test.ts
```

Expected: all PASS.

- [ ] **Step 5: Commit any fixes**

```bash
git add -A
git commit -m "fix(web): visual polish after clean redesign verification"
```
