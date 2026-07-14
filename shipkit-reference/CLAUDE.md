# CLAUDE.md — AI Assistant Guide

This file provides context for AI coding assistants (Claude Code, Cursor, Copilot, Windsurf) working in this repository.

## Project Overview

**Production-ready SaaS boilerplate** — a full-stack monorepo for building and shipping web applications fast.

**Stack:** Next.js 16 + Elysia.js + Bun + Drizzle ORM + Better Auth + shadcn/ui + next-intl + Polar.sh

**Tested in production** — this boilerplate has been used to build and deploy 4+ live SaaS applications. Every pattern and rule below comes from real production experience.

## Architecture

```
├── apps/
│   ├── web/          # Next.js 16 — public frontend (SSR/SSG, i18n, App Router)
│   ├── api/          # Elysia.js — REST API (typed, fast, Bun-native)
│   └── admin/        # Next.js — admin panel (RBAC, auth-gated, sidebar layout)
├── packages/
│   ├── auth/         # Better Auth — shared auth config (server + client)
│   ├── db/           # Drizzle ORM — schema, migrations, client
│   ├── cache/        # Redis client + cache service (ioredis)
│   ├── ui/           # shadcn/ui components + globals.css + Tailwind config
│   ├── email/        # Email templates (React Email + Resend)
│   ├── entities/     # Shared TypeScript types/interfaces
│   ├── cli/          # CLI utilities
│   ├── eslint-config/
│   └── typescript-config/
├── .claude/skills/   # AI-readable deployment & design guides
├── turbo.json        # Turborepo config
└── .env.example      # All environment variables
```

## Getting Started

```bash
# 1. Clone and install
git clone <repo-url> my-app && cd my-app
bun install

# 2. Configure environment
cp .env.example .env
# Edit .env with your database, auth secret, etc.

# 3. Set up database
bun run db:push   # or: bun run db:migrate

# 4. Start development
bun run dev       # starts all apps via Turborepo
```

Individual apps:
```bash
cd apps/web && bun run dev    # Frontend: http://localhost:3000
cd apps/api && bun run dev    # API: http://localhost:3001
cd apps/admin && bun run dev  # Admin: http://localhost:3002
```

## Key Packages

### `packages/auth` — Better Auth
- `server.ts` — server-side auth (used by API)
- `client.ts` — client-side auth helpers
- `config.ts` — shared auth configuration
- `access-control.ts` — RBAC roles and permissions

### `packages/db` — Drizzle ORM
- `src/schema/` — database tables (users, sessions, subscriptions, etc.)
- `drizzle.config.ts` — migration config
- `src/index.ts` — db client export

### `packages/cache` — Redis
- `redis.ts` — ioredis client with connection management
- `cache.ts` — CacheService with get/set/delete/invalidate patterns

### `packages/ui` — shadcn/ui
- `src/styles/globals.css` — CSS variables, theme tokens (light + dark)
- `components/` — reusable UI components
- Tailwind v4 configured

## Apps

### `apps/web` — Public Frontend
- Next.js 16 with App Router
- i18n via next-intl (en, ru, uz configured — customize as needed)
- next-themes for dark mode (default: system)
- Pages: landing, login, signup, pricing, blog
- SEO: sitemap.ts, robots.ts, JSON-LD components

### `apps/api` — Backend API
- Elysia.js (Bun-native, type-safe)
- Modules: v1/checkout, v1/users, v1/admin
- Rate limiting middleware (Redis-based)
- Polar.sh webhook handler
- CORS, auth context, RBAC built-in

### `apps/admin` — Admin Panel
- Auth-gated with RBAC
- Sidebar layout
- User management, subscription overview

## Payments (Polar.sh)

Built-in Polar.sh integration:
- `apps/api/src/modules/v1/checkout/controller.ts` — checkout + webhooks
- `packages/db/src/schema/subscriptions.ts` — subscription tracking
- `apps/web/app/[locale]/pricing/page.tsx` — pricing page with monthly/annual toggle
- Flow: User → Pricing → Checkout → Polar → Webhook → Subscription activated

## AI Skills (.claude/skills/)

Pre-written guides for common workflows:
- **deploy-workflow** — nginx, systemd, SSL, DNS setup
- **dev-workflow** — creating new features, adding pages, API routes
- **ui-ux-design** — design system rules, theme setup, accessibility
- **polar** — payment integration, products, webhooks

---

## Rules (MUST FOLLOW)

These rules come from real production bugs. Violating them causes issues that are hard to debug.

### 1. BetterAuth Base URL
```
WRONG: baseURL: process.env.NEXT_PUBLIC_API_URL  // → /api/api/auth/ (double /api/)
RIGHT: baseURL: process.env.NEXT_PUBLIC_APP_URL   // → /api/auth/ (correct)
```
BetterAuth appends `/api/auth` internally. Using the API URL (which already has `/api`) causes a double path.

### 2. Semantic Color Tokens ONLY
```
WRONG: bg-white, text-slate-900, border-gray-200, bg-gray-50
RIGHT: bg-background, text-foreground, border-border, bg-muted
```
Hardcoded colors break dark mode. ALWAYS use semantic tokens from globals.css:
- `bg-white` → `bg-background`
- `text-slate-900` → `text-foreground`
- `text-slate-500` → `text-muted-foreground`
- `border-slate-200` → `border-border`
- `bg-slate-50` → `bg-muted`
- `bg-white` (cards) → `bg-card`
- `text-blue-600` → `text-primary`

### 3. Dark Mode
- next-themes is configured with `defaultTheme="system"`
- NEVER force `className="light"` or `style={{ colorScheme: "light" }}` on html/body
- Both themes MUST work. Test both before deploying.

### 4. One Header in Layout
- Header lives in `layout.tsx` — ONE instance
- Page components must NOT render their own `<header>` with navigation/logo
- Pages can have toolbars/breadcrumbs, but no duplicate navbar

### 5. Brand Color (--primary)
- Default `--primary` in `globals.css` has a comment: `/* CHANGE THIS to your brand color */`
- Configure for BOTH light and dark themes
- Don't leave it as default — it's the first thing users see

### 6. Canonical URLs
```
WRONG: In layout.tsx: canonical: "https://myapp.com" (overrides ALL pages)
RIGHT: Each page defines its own canonical in page-level metadata
```
Hardcoding canonical in layout tells search engines every page is a duplicate of the homepage.

### 7. Payment Integration = 3 Parts
Never deploy a checkout without ALL three:
1. **Checkout** — creates payment session ✓
2. **Webhook** — receives payment confirmation from Polar ✓
3. **Subscription check** — frontend verifies user's plan ✓

Missing any one = money lost or users confused.

### 8. .env URLs
```env
NEXT_PUBLIC_APP_URL=https://myapp.com        # NO /api suffix
NEXT_PUBLIC_API_URL=https://myapp.com/api     # WITH /api suffix
BETTER_AUTH_URL=https://myapp.com             # Same as APP_URL (no /api)
```

### 9. Turbo Build Race Conditions
Parallel turbo builds can cause filesystem race conditions. If builds fail intermittently:
```bash
# Build web standalone instead
cd apps/web && bun run build
```

### 10. Admin vs Web
- Public-facing pages → `apps/web`
- Internal dashboards, admin panels → `apps/admin`
- Both exist in the monorepo — use the right one

### 11. API Build for Production
```bash
# Elysia.js with native modules (e.g., Sharp):
bun build src/index.ts --outdir dist --target bun --external sharp
```

## Common Commands

```bash
bun install              # Install all dependencies
bun run dev              # Dev mode (all apps)
bun run build            # Build all apps
bun run db:push          # Push schema to database
bun run db:migrate       # Run migrations
bun run db:studio        # Open Drizzle Studio
bun run lint             # Lint all packages
bun run typecheck        # Type-check all packages
```

## File Naming Conventions

- Components: `PascalCase.tsx` (or `kebab-case.tsx` for shadcn)
- Pages: `page.tsx` (Next.js App Router)
- API modules: `controller.ts`
- Schemas: `packages/db/src/schema/*.ts`
- Styles: `globals.css` in `packages/ui/src/styles/`

## Environment Variables

See `.env.example` for all variables with descriptions. Key groups:
- App URLs (APP_URL, API_URL)
- PostgreSQL connection
- Redis connection
- Better Auth secret
- Polar.sh payment tokens (optional)
- PostHog analytics (optional)
- Cloudflare R2 storage (optional)
- Resend email (optional)
