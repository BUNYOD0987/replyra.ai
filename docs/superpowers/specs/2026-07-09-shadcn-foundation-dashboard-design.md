# Design: shadcn Foundation + Dashboard Rebuild

**Date:** 2026-07-09
**Status:** Approved (pending spec review)
**Scope:** `apps/web` (foundation + dashboard), `apps/api` (metrics endpoint), `packages/db` (metrics queries)

---

## 1. Context & Problem

The dashboard (`/[locale]/(app)/app/dashboard`) reads as "AI slop": weak hierarchy,
thin stat cards, a gold-border-on-hover gimmick, hardcoded demo numbers, no charts.

The app has a bespoke design system ("Digital Silk Road" — lapis + gold on deep ink)
built on **Tailwind v4 CSS-first** (`@theme` in `src/app/globals.css`, no `tailwind.config`).
There is **no shadcn** installed; `components/ui/` holds hand-rolled parts (Button, Container…).

User wants shadcn standards + modern dashboard best practices, **keeping the brand**,
with **real data** and **charts**.

### Decomposition (full-app migration is multi-session)

The user chose "full app shadcn migration" as a **direction**. That is 12 pages + shell +
metrics — too large for one spec. This spec covers **only** the enabling foundation and the
dashboard (the demonstrated pain point). Remaining pages (agents, CRM, billing, knowledge,
conversations, workflow, analytics, settings, integrations, playground) become **follow-up
specs**, one at a time, reusing this foundation.

**This cycle ships:** shadcn foundation + token bridge → dashboard rebuild with real data + charts.

---

## 2. Decisions (locked)

| Topic | Decision |
|---|---|
| shadcn scope | Foundation + dashboard this cycle; other pages deferred |
| Palette | Keep Digital Silk Road; map into shadcn semantic tokens |
| Theme | **Dark-only** (app is `color-scheme: dark`, no light mode) |
| Primitives | **Base UI** (`@base-ui-components/react`), not Radix |
| Charts | Yes — area trend + KPI sparklines (Recharts) |
| Data | Real, workspace-scoped, via one metrics endpoint |
| "Yangi leadlar" | **Redefine** → unique contacts (`distinct externalChatId`) last 7d, relabel "Yangi kontaktlar" |
| "O'rtacha javob" | **Compute** avg latency via SQL window (user msg → next assistant msg) |

---

## 3. Sub-project A — shadcn Foundation + Token Bridge

### A.1 Dependencies to add (`apps/web`)
- `@base-ui-components/react` — primitives
- `class-variance-authority`, `clsx`, `tailwind-merge` — shadcn variant + class utilities
- `recharts` — charts
- `tw-animate-css` — shadcn v4 animation utilities (replaces `tailwindcss-animate`)

### A.2 `cn` upgrade
Current `src/lib/utils.ts` `cn` is a naive `filter(Boolean).join(" ")`. Replace with the
shadcn-standard `clsx` + `tailwind-merge` version. Signature unchanged → backward-compatible
with all existing callers (StatCard, PageHeader, etc.).

```ts
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

### A.3 Token bridge (highest-risk step — protect `globals.css`)
`shadcn init` tries to rewrite `globals.css` and can clobber the `@theme` Digital Silk Road
block. Mitigation:
1. **Back up** `globals.css` before any CLI run (`globals.css.bak`).
2. Do the mapping **by hand** — do not let the CLI overwrite the palette.
3. Add a `@theme inline` layer mapping shadcn semantic tokens to existing brand tokens.

Mapping (dark values only):

| shadcn token | Brand source |
|---|---|
| `--background` | `--color-ink` (#07090f) |
| `--card` / `--popover` | `--color-ink-2` (#0c1120) |
| `--foreground` / `--card-foreground` | `--color-silk` (#f6f1e3) |
| `--primary` | `--color-gold` (#f2c661) |
| `--primary-foreground` | `--color-ink` |
| `--secondary` / `--accent` | `--color-lapis` (#2d7dd2) |
| `--muted` | `--color-ink-3` (#131a2e) |
| `--muted-foreground` | `--color-muted` (#8993ab) |
| `--border` / `--input` | `--color-line` |
| `--ring` | `--color-gold` |
| `--radius` | `--radius-md` (16px) → shadcn `--radius` base 0.65rem |
| chart-1..5 | gold, lapis-glow, lapis, gold-soft, muted |

Keep existing `.bg-aurora`, `.glass`, `.eyebrow`, `.text-gradient` utilities — they are
brand assets, not slop. **Remove** reliance on `.card-pro` gold-border-hover for the dashboard
(replace with shadcn `Card`); leave the utility defined for other not-yet-migrated pages.

### A.4 Components to generate
shadcn (Base UI variant) components into `src/components/ui/`:
`card`, `button`, `badge`, `separator`, `avatar`, `dropdown-menu`, `input`, `chart`,
`skeleton`, `table`, `tabs`, `tooltip`.

> Note: shadcn's canonical blocks (e.g. `dashboard-01`) are Radix-based. With Base UI we use
> them as **layout/structure reference only** and build cards/chart with the Base UI component
> set + Recharts. Expect more hand-assembly than a Radix install (accepted trade-off).

### A.5 Foundation acceptance
- `bunx turbo check-types` passes for `@replyra/web`.
- Existing pages still render (naive→cn swap and new tokens do not break current styling).
- A throwaway `<Card>`/`<Button>` render on the dashboard route shows brand colors (gold primary,
  ink background), confirming the token bridge.

---

## 4. Sub-project B — Dashboard Rebuild

### B.1 Layout (reference: shadcn `dashboard-01`)
```
PageHeader: "Xush kelibsiz, {name}" + subtitle   (fixed windows this cycle: 14d trend / 7d contacts)
──────────────────────────────────────────────
KPI row  ▸ 4 × Card, responsive grid (1 / 2 / 4 cols)
         each: label · big value · delta badge (vs prev period) · inline sparkline
──────────────────────────────────────────────
Main grid (lg: 3 cols)
 ┌ col-span-2 ─────────────┐  ┌ col-span-1 ──────┐
 │ Conversations trend      │  │ Recent activity   │
 │ (area chart, 14d)        │  │ (real rows)       │
 ├──────────────────────────┤  ├───────────────────┤
 │ (activity moved up-right)│  │ Quick actions     │
 └──────────────────────────┘  └───────────────────┘
```
Density and spacing follow shadcn defaults (Card `gap-6`, `p-6`; page `space-y-6`). No
gradient-border hover. The un-slop comes from hierarchy + real charts, not the primitives.

### B.2 KPI cards (4)
| Card | Value | Delta | Sparkline |
|---|---|---|---|
| Jami chatlar | `count(conversations)` ws-scoped | % vs prev 14d | conversations/day 14d |
| Yangi kontaktlar | `count(distinct externalChatId)` 7d | % vs prev 7d | contacts/day 14d |
| Faol agentlar | `count(agents where status='active')` | ± vs prev | agents created/day 14d |
| O'rtacha javob | computed avg latency (s) | ± vs prev | latency/day 14d |

Delta color: green up / red down; for latency, **down is good** (invert).

### B.3 Trend chart
Recharts area chart via shadcn `ChartContainer`. X = day (14d), Y = conversations/day.
Gold stroke, gold→transparent gradient fill, tooltip, no gridlines except subtle horizontal.

### B.4 Recent activity (real)
Union of latest N events, newest first, from real rows:
- agent created (`agents.createdAt`)
- conversation started (`conversations.startedAt`, show `contactName`/channel)
- knowledge source uploaded (`knowledgeSources.createdAt`)
Rendered as a compact list with a colored dot + relative time (`next-intl` relative format).
Empty state (EmptyState component) when a fresh workspace has no events.

### B.5 Quick actions
Keep the 4 links (new agent, upload doc, connect channel, view analytics) but as shadcn
`Button variant="outline"` / list items with gold icon chips. No behavior change.

### B.6 Remove
- `DemoBadge` on the dashboard (data is now real).
- gold-border-hover card styling on this page.

---

## 5. Sub-project C — Metrics API + Queries

### C.1 DB query module (`packages/db`)
New `src/queries/metrics.ts` exporting workspace-scoped functions:
- `getOverviewKpis(workspaceId)` → 4 KPI values + prev-period values for deltas
- `getConversationTrend(workspaceId, days=14)` → `{ day, count }[]`
- `getAvgResponseLatency(workspaceId, days=14)` → seconds, via window function:
  ```sql
  -- per conversation, time from a user message to the next assistant message
  select avg(extract(epoch from (assistant_at - user_at)))
  from (
    select created_at as user_at,
           lead(created_at) over (partition by conversation_id order by created_at) as assistant_at,
           role,
           lead(role) over (partition by conversation_id order by created_at) as next_role
    from messages
    join conversations c on c.id = messages.conversation_id
    where c.workspace_id = $1 and messages.created_at > now() - interval '14 days'
  ) t
  where role = 'user' and next_role = 'assistant';
  ```
- `getUniqueContacts(workspaceId, days=7)` → `count(distinct external_chat_id)`
- `getRecentActivity(workspaceId, limit=8)` → merged recent rows

All scoped by `workspaceId`; no cross-workspace leakage.

### C.2 API endpoint (`apps/api`, Elysia)
`GET /metrics/overview` — auth-guarded, resolves `workspaceId` from session, returns:
```ts
{
  kpis: { chats, contacts, activeAgents, avgLatencySec,
          deltas: { chats, contacts, activeAgents, avgLatencySec } },
  trend: { day: string; count: number }[],
  activity: { type: string; label: string; at: string; channel?: string }[]
}
```
Typed via Elysia schema so Eden Treaty gives the web client end-to-end types.

### C.3 Web data fetch
Server component fetches via existing API client (Eden Treaty) at render (RSC), passes typed
props to client chart components. Sparkline/area chart are client components (Recharts needs DOM).

---

## 6. i18n
Update `messages/{uz,ru,en}.json`:
- `dashboard.stats.leads` → relabel "Yangi kontaktlar" (uz) / equivalents.
- Keep `response` label; values now real.
- Activity strings already exist; ensure keys cover conversation-started + knowledge-uploaded.

---

## 7. Out of Scope (this cycle)
- Migrating the 11 other pages + AppShell/Sidebar/Topbar to shadcn (follow-up specs).
- Light theme.
- Period toggle persistence / user settings.
- Realtime updates (page is fetch-on-load).
- Caching layer for metrics (queries are cheap at current scale; revisit if slow).

---

## 8. Risks & Mitigations
| Risk | Mitigation |
|---|---|
| `shadcn init` clobbers `globals.css` `@theme` | Back up first; hand-map tokens; never accept CLI overwrite of palette |
| Base UI has fewer shadcn blocks than Radix | Use blocks as structure ref only; hand-assemble; accepted |
| `cn` swap breaks existing styling | Same signature; twMerge is a superset; smoke-check existing pages |
| Latency window query wrong/slow | Verify against seeded data; index on `messages(conversation_id, created_at)` exists via FK; add if missing |
| Empty workspace → charts look broken | Explicit empty states + zero-safe delta math (guard div-by-zero) |

---

## 9. Acceptance Criteria
1. shadcn foundation installed; brand tokens drive shadcn primitives (gold primary on ink).
2. `bunx turbo check-types` + `bun run lint` clean.
3. Dashboard renders 4 real KPIs + deltas + sparklines, a 14d area trend, real activity feed,
   quick actions — no demo badge, no gold-border-hover.
4. All metrics workspace-scoped; a second workspace shows different numbers.
5. Fresh/empty workspace shows sensible zero-states, no crashes.
6. Existing pages unbroken by the `cn` + token changes.
