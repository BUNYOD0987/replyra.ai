# 🚀 ShipKit — Ship Your SaaS in Days, Not Months

**The modern, production-tested SaaS boilerplate.** Built with Next.js 16, Elysia.js, Bun, and everything you need to go from idea to paying customers.

> Built by indie hackers who've shipped 4+ production SaaS apps with this exact stack. Every feature exists because we needed it.

## Why ShipKit?

- **Battle-tested** — Not a weekend project. We've built and deployed real production apps, found the bugs, and fixed them.
- **Full-stack monorepo** — Frontend, API, admin panel, shared packages — all wired together.
- **Payments built-in** — Polar.sh integration with checkout, webhooks, and subscription management. Monthly + annual pricing out of the box.
- **Auth that works** — Better Auth with login, signup, sessions, RBAC, admin panel. No auth headaches.
- **AI-native** — Comes with `CLAUDE.md` and `.claude/skills/` — optimized for AI-assisted development with Claude Code, Cursor, and Copilot.
- **Dark mode by default** — next-themes with system detection. Both themes work perfectly.
- **i18n ready** — next-intl configured for multiple languages.
- **SEO done right** — Sitemap, robots.txt, JSON-LD, per-page metadata. Lessons learned from real Google indexing.

## Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Frontend | **Next.js 16** (App Router) | SSR/SSG, streaming, React Server Components |
| API | **Elysia.js** | Type-safe, Bun-native, ~10x faster than Express |
| Runtime | **Bun** | Fast installs, fast builds, fast everything |
| Database | **Drizzle ORM** + PostgreSQL | Type-safe SQL, zero overhead |
| Auth | **Better Auth** | Flexible, self-hosted, RBAC included |
| UI | **shadcn/ui** + Tailwind CSS v4 | Beautiful, accessible, customizable |
| Payments | **Polar.sh** | Developer-friendly, low fees, no Stripe complexity |
| Cache | **Redis** (ioredis) | Session cache, rate limiting, usage tracking |
| i18n | **next-intl** | Server + client translation |
| Email | **React Email** + Resend | Beautiful transactional emails |
| Monorepo | **Turborepo** | Parallel builds, shared packages |

## What's Included

### Apps
- **`apps/web`** — Public frontend with landing page, auth pages, pricing, blog
- **`apps/api`** — REST API with auth, checkout, webhooks, rate limiting
- **`apps/admin`** — Admin panel with RBAC, user management

### Packages (shared)
- **`packages/auth`** — Auth configuration (server + client + RBAC)
- **`packages/db`** — Database schema + Drizzle client
- **`packages/cache`** — Redis client + cache service
- **`packages/ui`** — shadcn/ui components + theme
- **`packages/email`** — Email templates
- **`packages/entities`** — Shared TypeScript types

### Built-in Features
- ✅ Authentication (email/password, sessions, admin roles)
- ✅ Payments (Polar.sh checkout + webhooks + subscription tracking)
- ✅ Rate limiting (Redis-based, configurable)
- ✅ Dark/Light mode (system default)
- ✅ Internationalization (3 languages configured)
- ✅ SEO (sitemap, robots.txt, JSON-LD, per-page meta)
- ✅ Landing page (hero, features, pricing, FAQ, CTA, footer)
- ✅ Admin panel (auth-gated, RBAC, sidebar layout)
- ✅ Type-safe API (Elysia + Eden client)
- ✅ AI-optimized (CLAUDE.md + skills for Claude Code/Cursor)

## Quick Start

```bash
# Clone
git clone <repo-url> my-saas && cd my-saas

# Install
bun install

# Configure
cp .env.example .env
# Edit .env with your database credentials, auth secret, etc.

# Database
bun run db:push

# Start everything
bun run dev
```

Open:
- Frontend: http://localhost:3000
- API: http://localhost:3001
- Admin: http://localhost:3002

## Deployment

See `.claude/skills/deploy-workflow/SKILL.md` for the complete deployment guide:
- Systemd services
- Nginx reverse proxy
- SSL certificates
- DNS configuration

## AI-Assisted Development

This boilerplate is optimized for AI coding tools:

- **`CLAUDE.md`** — comprehensive project guide for AI assistants
- **`.claude/skills/`** — step-by-step deployment, design, and payment integration guides
- Works with: **Claude Code**, **Cursor**, **GitHub Copilot**, **Windsurf**

Tell your AI: "Read CLAUDE.md first" and it'll understand the entire architecture.

## Customization Checklist

After cloning, customize these:

1. [ ] `packages/ui/src/styles/globals.css` — Change `--primary` to your brand color
2. [ ] `.env` — Configure all variables
3. [ ] `apps/web/components/landing/` — Customize landing page content
4. [ ] `packages/db/drizzle/schema.ts` — Add your domain entities
5. [ ] `apps/api/src/modules/v1/` — Add your API routes
6. [ ] `apps/web/messages/` — Update translations
7. [ ] `apps/web/app/favicon.ico` — Replace with your favicon

## License

Commercial license. See LICENSE for details.

---

Built with ❤️ by [DavrApps](https://davrapps.dev)
