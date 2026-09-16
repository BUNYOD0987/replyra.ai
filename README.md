# Replyra.AI

AI customer-support agents for Uzbek businesses. A client uploads their documents,
assembles an agent, and connects their channels — the agent then answers customers
on its own, in Russian and Uzbek, and hands the hard cases to a human.

Multi-tenant: one workspace per client. ~44,000 lines, 556 automated tests, three
interface languages kept at full parity (1,165 keys, checked in CI).

## What works today

**Channels.** Telegram bot, personal Telegram via MTProto, and a chat widget for any
website. Instagram and WhatsApp are complete — OAuth, signature-verified webhooks,
queues, delivery — but stay behind `NEXT_PUBLIC_META_CHANNELS_READY` until Meta approves.

**AI.** Agents with configurable language, tone and instructions. A knowledge base
with vector search (PDF/links/text → chunks → embeddings → pgvector). A playground
with copy and re-ask. A visual scenario editor with an executable runtime. Operator
takeover mid-conversation.

**Grounded answers.** When retrieval returns nothing — empty base, off-topic question,
or embeddings timing out — the agent receives `NO_KNOWLEDGE_DIRECTIVE` rather than
silence, and is barred from stating prices, hours, addresses or terms. It says it will
check with a colleague and offers a human. Greetings and small talk are exempt.

**CRM.** Bitrix24 (webhook) and amoCRM (token). A lead is created from the first
message on any channel, without duplicates. A built-in kanban and CSV export work with
no CRM connected at all.

**Dashboard.** Conversation inbox, analytics on real data, plans with 1/3/12-month
periods, message counter, account deletion, and two admin consoles.

**Public site.** Landing, blog, offer, privacy policy and a data-deletion guide —
server-rendered in ru/uz/en.

## Not yet

- **Voice** — only the Vapi webhook receiver and the database schema exist. No enable
  UI, no number, no client SDK. Marked "coming soon" on the site. This is a feature to
  build, not a key to obtain.
- **Payments** — Click and Payme are implemented and tested, but checkout returns
  `503 billing_not_configured` without merchant keys. The dashboard handles this: it
  reports which providers are actually configured and shows a manual-activation link
  until keys exist. Adding the keys brings the buttons back with no code change.

## Layout

Turborepo monorepo, Bun runtime, Biome for lint and format.

| Path | What |
|---|---|
| `apps/web` | Next.js 16 — dashboard and public site |
| `apps/api` | Elysia on Bun — REST API |
| `apps/queue` | Background worker |
| `packages/ai` | Agents, retrieval, embeddings |
| `packages/db` | Schema and migrations |
| `packages/queues` | Queue definitions |
| `packages/shared` | Types and helpers shared across apps |
| `packages/config` | Shared tooling config |
| `deploy/` | Deployment and database-restore scripts |
| `docs/plans/` | Decision history, phase by phase |

## Running it

```bash
bun install
cp .env.example .env      # fill in the values
bun run dev
```

## Deploying

The web app deploys itself: a push to `main` ships it via Vercel.

The API, the queue worker, Postgres 17 + pgvector and Redis run together under Docker
Compose on a single host, fronted by Caddy with Let's Encrypt. One script deploys all
of them and runs migrations as a step; another restores the database from the nightly
`pg_dump` (kept 7 daily, 4 weekly, 6 monthly). Both live in `deploy/`.

Production secrets are kept out of the repo — see `.env.deploy` in `.gitignore`.

## Where to look first

`STATUS.md` is the entry point when picking the work back up: it is the current truth
about what is deployed and what is half-built. `PLAN_V2.md` is the master plan but has
drifted in places; `STATUS.md` wins. Per-phase reasoning lives in `docs/plans/`.
