# Dashboard Clean Redesign — «Replyra Clean»

**Date:** 2026-07-11
**Status:** Approved (direction, scope, widgets confirmed by user)

## Goal

Replace the DAVRA v2 «Digital Silk Road» theme (dark-only, lapis + gold, glass/aurora/glow decor) with a professional, modern, clean UI in the spirit of shadcn dashboard-01: neutral palette, hairline borders, light + dark themes. Full redesign of the dashboard page; the rest of the app inherits the new theme via tokens.

## References

- shadcn dashboard-01 (ui.shadcn.com/examples/dashboard) — KPI cards with trend badges and insight lines, large area chart with period toggle, neutral palette.
- shadcn-admin (shadcn-admin.netlify.app) — classic admin layout.
- Shadcn UI Kit (shadcnuikit.com/dashboard/default) — widget grid density, whitespace.

## Decisions (confirmed with user)

1. **Direction:** clean-neutral. No glass/glow/aurora. Gold stays only as the accent (`--primary`).
2. **Scope:** whole app theme (globals.css tokens, light + dark) + shell + full dashboard page redesign. Other pages get the theme via tokens; only broken utility classes are cleaned up, no per-page redesign.
3. **Widgets:** extended set — 4 KPI cards, large trend chart with 7d/30d/90d toggle, channel breakdown, recent conversations table, activity feed. Quick actions move to the topbar.

## 1. Theme — globals.css

- Neutral palette matching shadcn `neutral` base: light (`#fafafa` background, white cards, `#0a0a0a` foreground) and dark (`#0a0a0a` background, `#171717` cards). Theme switching via `next-themes` (already installed); toggle in the topbar. Remove hard-coded `color-scheme: dark`.
- Gold (`#e8b14c` family) remains a single accent token: `--primary` (buttons, active nav item, focus ring). Lapis moves to `--chart-2` / info. Semantic `success` / `danger` unchanged.
- Remove utility classes and their uses: `.bg-aurora`, `.glass`, `.card-glass`, `.card-pro`, `.glow`, `.btn-glow`, `.text-gradient`, `.text-gradient-lapis`, film-grain noise, gradient tokens, gold/lapis glow shadows.
- Shadows: single quiet `shadow-xs` on cards. Borders: hairline `--border`.
- Fonts: **Inter** for body and headings; **JetBrains Mono** (`tabular-nums`) for numbers in KPI cards and tables. Space Grotesk removed.
- Radius: `--radius: 0.625rem`.
- Keep: custom scrollbar (neutralized), reduced-motion support, premium easing vars (harmless).

## 2. Shell

- **Sidebar** (`AppSidebar.tsx`): keep `inset` variant and current groups (Main / Product / Account). Neutral background, active item = primary tint. Remove decorative styling.
- **Topbar** (`AppTopbar.tsx`): SidebarTrigger + breadcrumb; right side — Quick Create dropdown (New agent / Upload doc / Connect channel), theme toggle, LocaleSwitcher, user avatar. Fake search box removed (⌘K palette is a later iteration).

## 3. Dashboard page

Grid per dashboard-01 pattern (`dashboard/page.tsx`):

- **Row 1 — 4 KPI cards:** title, large number (mono, tabular), trend badge (`↗ +12%`), one insight line («Trending up over 14 days»). No sparklines (the big chart owns trend display). Metrics: Chats, Leads/Contacts, Active Agents, Avg response latency.
- **Row 2 — 2/3 + 1/3:** left — area chart of conversations with 7d/30d/90d toggle (Recharts, primary gradient fill); right — «Channels» card (Telegram / Instagram / WhatsApp counts for the period), below it ActivityFeed.
- **Row 3:** recent conversations table — contact, channel badge, agent, last message, time; row click → conversation page.
- Empty states for zero-data workspaces on every widget.

## 4. API (`apps/api`)

- `metrics.overview`: accept `days` query param (7/30/90) for the trend.
- New: channel breakdown (count by `conversations.channel` for the period) and recent conversations (limit 8) — reuse the existing conversations list endpoint if suitable (verify at planning time).

## 5. Rest of the app

Tokens propagate automatically. One sweep replaces removed utility classes (`.glass`, `.card-pro`, `.glow`, `.bg-aurora`, `.text-gradient*`) with plain `Card` / neutral styles so nothing renders broken. Per-page redesign is explicitly out of scope.

## 6. Verification

- Screenshots light + dark via chrome-attach on localhost; visual comparison against references.
- `bun run build` passes; typecheck passes.
- Grep confirms no references to removed utility classes remain.

## Planning addendum (2026-07-11)

Discovered while writing the implementation plan:

- The marketing landing (`components/sections/*`, `Nav`, `Footer`) and auth pages are the heaviest users of the DAVRA decorative utilities (`.bg-aurora`, `.glass`, `.card-pro`, `.text-gradient*`). They stay visually untouched: raw palette tokens and decorative utilities remain in `globals.css`, and the landing + auth subtrees get a pinned `dark` class. The clean-neutral restyle applies to app scope only (`components/app/*`, `(app)` routes).
- Consequently Space Grotesk stays loaded for the landing; it is removed from app-scope components only.
- Trend period selection ships as a separate `GET /metrics/trend?days=7|30|90` endpoint; `overview` returns a fixed 30-day trend plus the new `channels` and `recentConversations` fields.

## Out of scope

- ⌘K command palette (topbar button is a later iteration).
- Per-page redesign of agents/CRM/billing/etc.
- New metrics beyond channel breakdown and recent conversations.
