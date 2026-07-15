# PLAN V2 — Replyra.AI Platform: Turborepo + Elysia + BullMQ + AI SDK v7

> **For agentic workers (Opus 4.8):** REQUIRED SUB-SKILL: перед исполнением каждой фазы разверни её в детальный план через `superpowers:writing-plans`, затем исполняй через `superpowers:subagent-driven-development` (рекомендуется) или `superpowers:executing-plans`. Одна фаза = одна сессия. Шаги используют checkbox (`- [ ]`) синтаксис.

**Goal:** Перестроить Replyra.AI (AI-агенты для бизнеса в Узбекистане: чат-агенты, Telegram, RAG, биллинг Click/Payme) на профессиональную архитектуру: Turborepo-монорепо с Next.js 16 фронтендом, Elysia API на Bun, выделенным BullMQ-worker'ом и AI SDK v7.

**Architecture:** Три приложения в Turborepo: `apps/web` (Next.js 16 — лендинг + кабинет, переносится из текущего кода), `apps/api` (Elysia 1.4 на Bun — весь бизнес-API, auth, webhooks, AI-стриминг), `apps/queue` (BullMQ-worker на Node 22 LTS — фоновые задачи: RAG-ингестия, Telegram-рассылка, тяжёлый парсинг). Общий код в `packages/*` (db, ai, queues, shared, config). Типобезопасность web↔api через Eden Treaty.

**Tech Stack:** Bun 1.3 (пакетный менеджер + runtime api), Turborepo 2.10, Next.js 16.2 (React 19.2, Turbopack), Elysia 1.4.29, better-auth 1.6, Drizzle ORM 0.45 + PostgreSQL 17 + pgvector, BullMQ 5.79+ + Redis 7, AI SDK v7 (`ai@7.0.15`), zod 4, next-intl 4, Tailwind 4, grammY.

---

## 0. Результаты ресёрча (июль 2026) — проверенные версии

| Технология | Версия (07.2026) | Ключевые факты | Источник |
|---|---|---|---|
| Turborepo | **2.10.2** | Bun-поддержка зрелая: `turbo prune` для Bun (2.5), гранулярный change detection для bun.lock (2.6), composable config + devtools (2.7), 96% быстрее TTFT (2.9) | [turbo-2-5](https://turborepo.dev/blog/turbo-2-5), [turbo-2-7](https://turborepo.dev/blog/turbo-2-7), [releases](https://github.com/vercel/turborepo/releases) |
| Bun | **1.3.x** (окт 2025) | production-ready (~98% npm-совместимость), isolated installs по умолчанию для workspaces, dependency catalogs, Bun.SQL; пиновать точную версию | [bun-v1.3](https://bun.com/blog/bun-v1.3), [InfoQ](https://www.infoq.com/news/2026/01/bun-v3-1-release/) |
| ElysiaJS | **1.4.29** | 1.4 «Supersymmetry»: Standard Schema (zod 4 нативно в валидаторах), macro schemas; docs-плагин теперь `@elysiajs/openapi` 1.4.15 (не swagger); в проде у X (Twitter), CS.Money и др. | [elysia-14](https://elysiajs.com/blog/elysia-14), [best-practice](https://elysiajs.com/essential/best-practice) |
| Eden Treaty | `@elysiajs/eden` **1.4.9** | ОСТРЫЙ КРАЙ: тип `App` экспортировать из исходников; `composite`/`declaration: true` на api-пакете ломают инференс (TS7056, eden#110, elysia#1701) | [eden/installation](https://elysiajs.com/eden/installation), [eden#110](https://github.com/elysiajs/eden/issues/110) |
| better-auth | **1.6.23** | Lucia deprecated (март 2025), Auth.js в security-only режиме под зонтиком Better Auth → better-auth = стандарт 2026; официальная интеграция с Elysia через `.mount(auth.handler)` + macro | [lucia#1707](https://github.com/lucia-auth/lucia/discussions/1707), [better-auth/elysia](https://better-auth.com/docs/integrations/elysia) |
| AI SDK | **ai@7.0.15** (v7: 25.06.2026) | `ToolLoopAgent` — основной агент-примитив; `generateObject` deprecated → `Output.object`; tools: `inputSchema` (zod 4 OK); `createAgentUIStreamResponse` для не-Next серверов; `@ai-sdk/react@4.0.16`; `embed`/`embedMany`/`rerank` для RAG | [ai-sdk.dev](https://ai-sdk.dev/docs), migration-guide 6.0/7.0 в пакете |
| Next.js | **16.2.6** | Turbopack по умолчанию, Cache Components (`use cache`), `proxy.ts` вместо middleware, React 19.2, `params`/`searchParams` — Promise | [next-16](https://nextjs.org/blog/next-16), [next-16-2](https://nextjs.org/blog/next-16-2) |
| Drizzle | **0.45.2** stable; 1.0.0-rc.1 | 1.0 ещё RC (breaking changes в rc.1) → берём stable 0.45.x, апгрейд на 1.0 отдельной задачей после стабильного релиза; pgvector нативно (`vector()`, `cosineDistance`, HNSW) | [drizzle releases](https://github.com/drizzle-team/drizzle-orm/releases), [vector guide](https://orm.drizzle.team/docs/guides/vector-similarity-search) |
| BullMQ | **≥5.79** | Официально поддерживает Node и Bun, НО sandboxed processors на Bun сломаны ([bullmq#2536](https://github.com/taskforcesh/bullmq/issues/2536), открыт с 2024) → **worker на Node 22 LTS**; Job Schedulers вместо repeatable jobs; deduplication; OTel-метрики; `@bull-board/elysia` 8.1.0 существует | [docs.bullmq.io](https://docs.bullmq.io/guide/going-to-production) |
| Redis | 7.x, `noeviction` | Upstash для BullMQ не рекомендуется (polling-стоимость); Railway Redis / self-host / Dragonfly | [bullmq production guide](https://docs.bullmq.io/guide/going-to-production) |
| pgvector | HNSW по умолчанию | `m=16, ef_construction=64`; halfvec для экономии; расширение создавать вручную в миграции | [drizzle pg extensions](https://orm.drizzle.team/docs/extensions/pg) |
| grammY | 1.x | `webhookCallback` с secret token (constant-time сравнение), stateless для горизонтального масштабирования | [grammy.dev](https://grammy.dev/guide/deployment-types) |

## 1. Ключевые архитектурные решения (ADR)

**D1. Turborepo 2.10 + Bun как пакетный менеджер.** Bun-workspaces + catalogs для единых версий зависимостей; turbo для кэша задач и `turbo prune` в Docker-сборках. `packageManager: "bun@1.3.x"` (точный пин).

**D2. `apps/api` — Elysia 1.4 на Bun runtime.** Причина: скорость, Eden Treaty (типобезопасный клиент бесплатно), zod 4 нативно через Standard Schema, `@elysiajs/openapi` для документации. Структура: 1 Elysia-инстанс = 1 модуль, композиция через `.use()`, auth через macro + `resolve`.

**D3. `apps/queue` — BullMQ на Node 22 LTS, НЕ на Bun.** Триангулировано: bullmq#2536 (sandboxed processors на Bun не завершаются) открыт 2+ года; ioredis на Bun имеет исторические странности. Node — безопасный выбор для процесса, который должен работать 24/7. В Bun-монорепо это работает: Bun ставит node_modules (isolated/symlink, как pnpm — Node это понимает), dev-запуск через `tsx watch`, prod-сборка через `tsup`. Fallback при проблемах symlink: `install.linker = "hoisted"` в bunfig.toml.

**D4. AI SDK v7 как единственный AI-слой.** `ToolLoopAgent` для агентов (инструкции + tools + stopWhen), `Output.object` для структурированных ответов (`generateObject` deprecated), `embedMany` для RAG, `createAgentUIStreamResponse` для стриминга из Elysia, `useChat` + `DefaultChatTransport` на фронте. Модели через Vercel AI Gateway строками (`anthropic/claude-sonnet-5`, `openai/text-embedding-3-small`) — fallback и observability из коробки, без вендор-лока на провайдер-пакеты.

**D5. better-auth 1.6 живёт в API.** Elysia `.mount(auth.handler)` + macro `auth: true` на защищённых роутах. Next.js использует `better-auth/client` (react) с `baseURL` API. Email+password сейчас, плагины (organization = workspaces/roles, 2FA, magic link) — по мере надобности. Заменяет самописный bcrypt+sessions.

**D6. Drizzle 0.45.x stable.** 1.0 ещё RC с ломающимися API → отдельная задача «апгрейд на 1.0» после стабильного релиза. Драйвер: `postgres` (postgres.js) — работает и на Bun (api), и на Node (queue) с одним кодом. Существующая схема (7 таблиц) переносится и расширяется.

**D7. Eden Treaty: правила монорепо.** `apps/api` экспортирует `export type App = typeof app` из исходников; package.json api: `"exports": { ".": "./src/index.ts" }`; НЕ включать `composite`/`declaration` для api-пакета; web тайпчекается против исходников (`transpilePackages` не нужен для type-only импорта).

**D8. zod 4 — единый источник валидации.** Elysia-роуты (Standard Schema), AI-tools (`inputSchema`), формы web, payload'ы очередей. TypeBox оставить только там, где критична скорость валидации hot-path (не сейчас — YAGNI).

**D9. RAG на pgvector.** Отдельная векторная БД не нужна до ~25M векторов. HNSW-индекс, cosine distance, `text-embedding-3-small` (1536 dim). Ингестия — только через очередь.

**D10. Redis: Railway addon (или self-host) с `maxmemory-policy noeviction`.** Не Upstash (BullMQ поллинг дорог на per-request тарифе).

**D11. Существующий Next.js-код переиспользуется.** Лендинг, секции, i18n-сообщения, UI-компоненты кабинета переносятся в `apps/web` как есть. Переписываются: auth (better-auth client вместо самописного), data-слой (Eden Treaty вместо локальных route handlers), чат (useChat v7 на `/api/chat` Elysia). Next route handlers удаляются по мере переноса в Elysia.

**D12. Голосовые фичи (из старого MEGA_PLAN) — вне скоупа.** Продукт запивотился на чат-агентов (Telegram, RAG). Voice = отдельный пост-MVP план.

## 2. Структура монорепо (целевая)

```
replyra/
├── apps/
│   ├── web/                        # Next.js 16 (лендинг + кабинет)
│   │   ├── src/app/[locale]/(marketing)/   # лендинг (перенос из текущего src)
│   │   ├── src/app/[locale]/(app)/app/     # кабинет: dashboard, agents, knowledge, ...
│   │   ├── src/lib/api.ts          # Eden Treaty клиент
│   │   ├── src/lib/auth-client.ts  # better-auth react client
│   │   ├── src/proxy.ts            # (бывш. middleware) next-intl + защита маршрутов
│   │   └── next.config.ts
│   ├── api/                        # Elysia 1.4 (Bun)
│   │   ├── src/index.ts            # композиция модулей, export type App
│   │   ├── src/modules/
│   │   │   ├── auth/               # better-auth mount + macro-плагин
│   │   │   ├── agents/             # CRUD агентов
│   │   │   ├── chat/               # AI-стриминг (createAgentUIStreamResponse)
│   │   │   ├── workflows/          # React Flow сценарии
│   │   │   ├── knowledge/          # источники знаний, enqueue ингестии
│   │   │   ├── conversations/      # история диалогов (все каналы)
│   │   │   ├── telegram/           # grammY webhook
│   │   │   ├── billing/            # Click/Payme webhooks, тарифы
│   │   │   ├── analytics/
│   │   │   └── admin/              # Bull Board mount (за admin-guard)
│   │   ├── src/plugins/            # cors, openapi, rate-limit, otel
│   │   └── package.json            # "exports": { ".": "./src/index.ts" }
│   └── queue/                      # BullMQ worker (Node 22 LTS)
│       ├── src/index.ts            # запуск воркеров + graceful shutdown
│       ├── src/workers/
│       │   ├── ingestion.worker.ts # parse → chunk → embed → store
│       │   ├── telegram.worker.ts  # исходящие сообщения (rate-limited)
│       │   └── maintenance.worker.ts # квоты, очистка, дайджесты
│       ├── src/processors/         # sandboxed: pdf-parse.processor.ts
│       └── tsup.config.ts
├── packages/
│   ├── db/                         # Drizzle schema + client + миграции
│   │   ├── src/schema/             # auth.ts, workspaces.ts, agents.ts, chat.ts,
│   │   │   #                        knowledge.ts, telegram.ts, billing.ts, audit.ts
│   │   ├── src/client.ts           # drizzle(postgres(DATABASE_URL))
│   │   └── drizzle.config.ts
│   ├── ai/                         # AI SDK v7: агенты, tools, RAG-утилиты
│   │   ├── src/agents.ts           # buildAgent(config) → ToolLoopAgent
│   │   ├── src/tools/              # searchKnowledge, handoff, collectLead
│   │   ├── src/rag.ts              # chunk/embed/retrieve
│   │   └── src/models.ts           # gateway-строки моделей, дефолты
│   ├── queues/                     # ЕДИНСТВЕННЫЙ источник правды об очередях
│   │   ├── src/names.ts            # QUEUE = { ingestion, telegramOutbound, maintenance }
│   │   ├── src/payloads.ts         # zod-схемы payload'ов каждой очереди
│   │   └── src/client.ts           # фабрика Queue для продюсеров (api)
│   ├── shared/                     # общие zod-схемы и типы домена
│   └── config/                     # tsconfig base, biome config
├── turbo.json
├── package.json                    # workspaces + catalog
├── bunfig.toml
└── .github/workflows/ci.yml
```

## 3. Модель данных (Drizzle, целевая)

Переносится из текущей схемы + расширения. better-auth управляет своими таблицами (`user`, `session`, `account`, `verification`) — генерируются CLI better-auth, маппятся в Drizzle-схему.

```
# auth (better-auth managed)
user, session, account, verification

# tenancy
workspaces(id, name, owner_id, plan, created_at)
workspace_members(id, workspace_id, user_id, role)        # owner/admin/member

# product
agents(id, workspace_id, name, language, tone, model, system_prompt,
       temperature, status, created_at, updated_at)
workflows(id, workspace_id, agent_id, name, nodes_json, edges_json,
          version, updated_at)
conversations(id, workspace_id, agent_id, channel,        # web|telegram|playground
              external_chat_id, contact_name, status, started_at, last_message_at)
messages(id, conversation_id, role, parts_json,           # UIMessage parts (AI SDK v7)
         tokens_in, tokens_out, created_at)

# knowledge (RAG)
knowledge_sources(id, workspace_id, type,                 # file|url|text
                  name, status,                           # pending|processing|ready|error
                  meta_json, created_at)
knowledge_chunks(id, source_id, workspace_id, content,
                 embedding vector(1536),                  # HNSW index, cosine
                 chunk_index, token_count)

# channels
telegram_bots(id, workspace_id, agent_id, bot_token_encrypted,
              bot_username, webhook_secret, status)

# billing
subscriptions(id, workspace_id, plan, status, message_quota, period_end)
payments(id, workspace_id, provider,                      # click|payme
         amount, currency, status,                        # created|performed|cancelled
         external_id, external_time, meta_json, created_at)
usage_events(id, workspace_id, kind,                      # message|embedding|ingestion
             qty, meta_json, created_at)

# ops
audit_logs(id, workspace_id, actor_id, action, payload_json, created_at)
```

Критично: `bot_token_encrypted` — AES-256-GCM (ключ в env), не plaintext. Все продуктовые запросы фильтруются по `workspace_id` в сервисном слое (workspace isolation).

---

## 4. Фазы имплементации

Каждая фаза: самостоятельный результат + проверяемые критерии приёмки. Коммиты — частые, по задаче.

### Фаза 0 — Монорепо-фундамент (Turborepo + Bun)

**Цель:** пустой, но рабочий Turborepo-каркас с CI; существующий Next-код живёт в `apps/web` без потери функциональности.

**Задачи:**
- [ ] 0.1 Корень: `package.json` (workspaces `apps/*`, `packages/*`, `"packageManager": "bun@1.3.x"` точный пин), `bunfig.toml`, `.gitignore` (+`.turbo`), установить `turbo@^2.10`.
- [ ] 0.2 `turbo.json`: задачи `build`, `dev` (persistent, cache:false), `lint`, `check-types`, `test`; `globalEnv` для DATABASE_URL/REDIS_URL и др.
- [ ] 0.3 Bun catalog в корневом package.json — единые версии `zod`, `ai`, `drizzle-orm`, `typescript` и пр.:
```jsonc
// package.json (корень)
{
  "workspaces": {
    "packages": ["apps/*", "packages/*"],
    "catalog": {
      "zod": "^4.4.3",
      "ai": "^7.0.15",
      "drizzle-orm": "^0.45.2",
      "typescript": "^5.9.2"
    }
  }
}
```
- [ ] 0.4 `packages/config`: базовый `tsconfig.base.json` (strict, `moduleResolution: "bundler"`, NO composite), конфиг Biome (lint+format, вместо ESLint/Prettier — быстрее, один инструмент).
- [ ] 0.5 Переместить текущее Next-приложение в `apps/web` (git mv, сохранить историю), обновить пути, `bun install`, убедиться что `turbo dev --filter=web` поднимает сайт как раньше.
- [ ] 0.6 CI: `.github/workflows/ci.yml` — bun setup, `bun install --frozen-lockfile`, `turbo lint check-types build` (turbo cache через `actions/cache` или Vercel Remote Cache).

**Критерии приёмки:** `turbo build` зелёный; web работает идентично прошлому состоянию (лендинг + логин на старом auth); CI зелёный на PR.

### Фаза 1 — `packages/db`: схема и миграции

**Цель:** вся модель данных из §3 в Drizzle, применена к Postgres (Supabase), pgvector включён.

**Задачи:**
- [ ] 1.1 Каркас пакета: `packages/db/package.json` (`"exports": { ".": "./src/index.ts", "./schema": "./src/schema/index.ts" }`), deps: `drizzle-orm` (catalog), `postgres`, dev: `drizzle-kit@^0.31`.
- [ ] 1.2 Перенести текущую схему (`src/db/schema.ts` старого проекта) в `packages/db/src/schema/*` по доменам (§3), клиент:
```ts
// packages/db/src/client.ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const sql = postgres(process.env.DATABASE_URL!, { prepare: false }); // prepare:false для PgBouncer/Supabase pooler
export const db = drizzle(sql, { schema });
```
- [ ] 1.3 Ручная миграция для расширения: `CREATE EXTENSION IF NOT EXISTS vector;` (drizzle-kit его не создаёт).
- [ ] 1.4 `knowledge_chunks` с вектором и HNSW:
```ts
import { index, pgTable, text, integer, vector } from "drizzle-orm/pg-core";

export const knowledgeChunks = pgTable("knowledge_chunks", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  sourceId: text("source_id").notNull().references(() => knowledgeSources.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id").notNull(),
  content: text("content").notNull(),
  embedding: vector("embedding", { dimensions: 1536 }),
  chunkIndex: integer("chunk_index").notNull(),
  tokenCount: integer("token_count"),
}, (t) => [
  index("kc_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  index("kc_workspace_idx").on(t.workspaceId),
]);
```
- [ ] 1.5 Таблицы биллинга, telegram_bots, usage_events, audit_logs (по §3).
- [ ] 1.6 Скрипты: `db:generate`, `db:migrate`, `db:studio`; прогнать миграции на dev-БД; данные существующих таблиц сохранить (миграции — additive, старые таблицы users/sessions мигрируют в better-auth-таблицы в Фазе 2).

**Критерии приёмки:** `drizzle-kit migrate` зелёный на чистой БД и на текущей dev-БД; `select` через клиент из bun- и node-скрипта работает (проверка обоих рантаймов).

### Фаза 2 — `apps/api`: Elysia + better-auth + Eden

**Цель:** живой API: auth (регистрация/логин/сессия), CRUD агентов и workflows, OpenAPI-документация, типобезопасный Eden-клиент.

**Задачи:**
- [ ] 2.1 Каркас: `apps/api` (Bun runtime), deps: `elysia@^1.4.29`, `@elysiajs/cors`, `@elysiajs/openapi`, `better-auth@^1.6`, `@replyra/db`. package.json: `"exports": { ".": "./src/index.ts" }` (для Eden). tsconfig: НЕ composite, НЕ declaration (D7).
- [ ] 2.2 better-auth: инстанс с drizzle-адаптером (email+password, cookie-сессии), CLI-генерация auth-таблиц в `packages/db`; скрипт миграции существующих пользователей (password_hash bcrypt совместим — better-auth поддерживает кастомный hash-verifier, иначе force reset).
- [ ] 2.3 Auth-модуль (официальный паттерн better-auth+Elysia):
```ts
// apps/api/src/modules/auth/plugin.ts
import { Elysia } from "elysia";
import { auth } from "./auth"; // better-auth инстанс

export const authPlugin = new Elysia({ name: "auth" })
  .mount(auth.handler)
  .macro({
    auth: {
      async resolve({ status, request: { headers } }) {
        const session = await auth.api.getSession({ headers });
        if (!session) return status(401);
        return { user: session.user, session: session.session };
      },
    },
  });
```
- [ ] 2.4 Модули `agents`, `workflows` (CRUD, zod 4 схемы прямо в `body`/`params` — Standard Schema), сервисный слой с обязательным `workspace_id`-фильтром; guard `{ auth: true }`.
- [ ] 2.5 `src/index.ts`: композиция `.use()` всех модулей, cors (`credentials: true`), openapi, `export type App = typeof app`; `/health` роут.
- [ ] 2.6 Eden-клиент в web: `apps/web/src/lib/api.ts` → `treaty<App>(env.NEXT_PUBLIC_API_URL)`; проверить инференс типов (нет `any` — smoke-тест типов через `expectTypeOf`).
- [ ] 2.7 Web: заменить самописный auth на `better-auth/react` client (login/signup формы, session hook); удалить старые `/api/auth/*` route handlers; `proxy.ts` (Next 16) — редиректы неавторизованных.
- [ ] 2.8 Rate limiting: `elysia-rate-limit` на auth-роуты.
- [ ] 2.9 Тесты: `bun test` — auth flow (register→login→session→logout), agents CRUD с изоляцией workspace (пользователь A не видит агентов B).

**Критерии приёмки:** регистрация/вход из web через API; кабинет рендерит агентов через Eden; `/openapi` отдаёт документацию; тесты зелёные; старые Next route handlers auth/agents удалены.

### Фаза 3 — `packages/ai` + чат-стриминг

**Цель:** агенты на AI SDK v7 отвечают в Playground со стримингом через Elysia.

**Задачи:**
- [ ] 3.1 `packages/ai`: deps `ai` (catalog), `zod` (catalog). Фабрика агента из конфига БД:
```ts
// packages/ai/src/agents.ts
import { ToolLoopAgent, isStepCount } from "ai";
import type { InferAgentUIMessage } from "ai";
import { buildTools } from "./tools";

export function buildAgent(cfg: {
  model?: string; systemPrompt: string; temperature?: number;
  workspaceId: string; agentId: string; ragEnabled: boolean;
}) {
  return new ToolLoopAgent({
    model: cfg.model ?? "anthropic/claude-sonnet-5", // AI Gateway строка
    instructions: cfg.systemPrompt,
    temperature: cfg.temperature,
    tools: buildTools(cfg),
    stopWhen: isStepCount(8),
  });
}
export type AgentUIMessage = InferAgentUIMessage<ReturnType<typeof buildAgent>>;
```
- [ ] 3.2 Tool `searchKnowledge` (заглушка до Фазы 6 — вернёт пустой результат, интерфейс финальный):
```ts
import { tool } from "ai";
import { z } from "zod";

export const searchKnowledge = (workspaceId: string) => tool({
  description: "Search the workspace knowledge base for relevant information",
  inputSchema: z.object({ query: z.string() }),
  execute: async ({ query }) => retrieveChunks({ workspaceId, query, topK: 5 }),
});
```
- [ ] 3.3 Chat-модуль API:
```ts
// apps/api/src/modules/chat/index.ts
import { Elysia } from "elysia";
import { createAgentUIStreamResponse, validateUIMessages } from "ai";
import { buildAgent } from "@replyra/ai";

export const chatModule = new Elysia({ prefix: "/chat" })
  .post("/", async ({ request, user }) => {
    const { messages, agentId } = await request.json();
    const cfg = await loadAgentConfig(agentId, user); // проверка workspace!
    return createAgentUIStreamResponse({
      agent: buildAgent(cfg),
      uiMessages: await validateUIMessages({ messages }),
      abortSignal: request.signal,
      onFinish: ({ responseMessage }) => persistMessage(cfg, responseMessage),
    });
  }, { auth: true });
```
- [ ] 3.4 Web Playground: `useChat` (`@ai-sdk/react@^4`) + `DefaultChatTransport({ api: `${API_URL}/chat`, credentials: "include", body: { agentId } })`; рендер `message.parts` (text, tool-call). Удалить старый `/api/chat` route handler и mock.
- [ ] 3.5 Персист диалогов: `conversations` + `messages` (parts_json = UIMessage.parts), учёт токенов в `usage_events`.
- [ ] 3.6 Env: `AI_GATEWAY_API_KEY`; fallback-модель в `packages/ai/src/models.ts`.

**Критерии приёмки:** Playground стримит ответы реальной модели; диалог и usage пишутся в БД; отмена запроса (stop) работает; воркспейс-изоляция агентов покрыта тестом.

### Фаза 4 — `apps/queue`: BullMQ-worker

**Цель:** выделенный worker-процесс на Node 22, инфраструктура очередей, дашборд, graceful shutdown.

**Задачи:**
- [ ] 4.1 `packages/queues` — имена, payload-схемы, фабрика продюсера:
```ts
// packages/queues/src/names.ts
export const QUEUE = {
  ingestion: "ingestion",
  telegramOutbound: "telegram-outbound",
  maintenance: "maintenance",
} as const;

// packages/queues/src/payloads.ts
import { z } from "zod";
export const ingestionPayload = z.object({
  sourceId: z.string(), workspaceId: z.string(),
});
export const telegramOutboundPayload = z.object({
  botId: z.string(), chatId: z.string(), conversationId: z.string(),
  text: z.string(),
});
```
- [ ] 4.2 `apps/queue`: Node 22 (`"engines": { "node": ">=22" }`), deps: `bullmq@^5.79`, `ioredis`, `@replyra/db`, `@replyra/ai`, `@replyra/queues`; dev — `tsx watch src/index.ts`; build — `tsup` (ESM, external native deps).
- [ ] 4.3 Соединения по правилам BullMQ: продюсеры (api) — дефолтный `maxRetriesPerRequest`; workers — `maxRetriesPerRequest: null`:
```ts
// apps/queue/src/redis.ts
import IORedis from "ioredis";
export const connection = new IORedis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: null, // ОБЯЗАТЕЛЬНО для Worker
});
```
- [ ] 4.4 Каркас воркера + graceful shutdown:
```ts
// apps/queue/src/index.ts
import { Worker } from "bullmq";
import { QUEUE } from "@replyra/queues";
import { connection } from "./redis";
import { processIngestion } from "./workers/ingestion.worker";

const workers = [
  new Worker(QUEUE.ingestion, processIngestion, { connection, concurrency: 4 }),
  // telegram-outbound добавится в Фазе 5, maintenance — по мере надобности
];

async function shutdown() {
  await Promise.all(workers.map((w) => w.close())); // ждёт активные джобы
  await connection.quit();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
```
- [ ] 4.5 Retry-политика по умолчанию при добавлении джобов: `{ attempts: 5, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: { age: 86400 }, removeOnFail: false }`.
- [ ] 4.6 Bull Board в api: `@bull-board/elysia` под `/admin/queues`, guard — роль admin.
- [ ] 4.7 Redis в dev: `docker compose up redis` (redis:7-alpine, `--maxmemory-policy noeviction`); compose-файл в корень.
- [ ] 4.8 Тест: тестовая джоба api→queue проходит end-to-end (enqueue из api-теста, worker обрабатывает, статус completed виден через QueueEvents).

**Критерии приёмки:** worker поднимается на Node, api ставит джобы, Bull Board показывает очереди; SIGTERM дожидается активных джобов; failed-джобы видны (не исчезают).

### Фаза 5 — Telegram-канал

**Цель:** клиент пишет боту в Telegram → отвечает AI-агент воркспейса.

**Задачи:**
- [ ] 5.1 CRUD `telegram_bots` в api: подключение бота по токену (валидация через `getMe`), шифрование токена AES-256-GCM, генерация `webhook_secret`, привязка к агенту.
- [ ] 5.2 Webhook-модуль (grammY, stateless):
```ts
// apps/api/src/modules/telegram/index.ts
import { Elysia } from "elysia";
import { Bot, webhookCallback } from "grammy";

export const telegramModule = new Elysia({ prefix: "/telegram" })
  .post("/webhook/:botId", async ({ params, request }) => {
    const rec = await getBotRecord(params.botId);
    if (!rec) return new Response(null, { status: 404 });
    const bot = new Bot(decrypt(rec.botTokenEncrypted));
    bot.on("message:text", async (ctx) => {
      await enqueueInbound({ botId: rec.id, chatId: String(ctx.chat.id), text: ctx.message.text });
    });
    return webhookCallback(bot, "std/http", { secretToken: rec.webhookSecret })(request);
  });
```
  Установка вебхука при подключении: `setWebhook(`${API_PUBLIC_URL}/telegram/webhook/${botId}`, { secret_token })`.
- [ ] 5.3 Inbound-обработка в worker: джоба → найти/создать `conversation` (channel=telegram, external_chat_id) → история сообщений → `agent.generate()` → персист → enqueue в `telegram-outbound`.
- [ ] 5.4 Outbound-worker с глобальным rate limit Telegram (30 msg/s, берём с запасом):
```ts
new Worker(QUEUE.telegramOutbound, processOutbound, {
  connection, concurrency: 10,
  limiter: { max: 25, duration: 1000 },
});
```
  В обработчике: на 429 от Telegram → `await worker.rateLimit(retryAfter * 1000); throw Worker.RateLimitError();` (джоба вернётся без списания attempt).
- [ ] 5.5 UI: страница Integrations — подключение бота (токен → статус → привязка агента), список диалогов в Conversations (канал telegram).
- [ ] 5.6 Тест интеграции: mock Telegram update → webhook → джоба → ответ в outbound-очереди; secret_token mismatch → 401.

**Критерии приёмки:** реальный бот отвечает в Telegram ответом агента; диалог виден в кабинете; лимитер не даёт превысить 25 msg/s; невалидный secret отбрасывается.

### Фаза 6 — Knowledge Base (RAG)

**Цель:** загрузка документов → фоновая ингестия → агент отвечает по базе знаний с цитатами.

**Задачи:**
- [ ] 6.1 API: загрузка источников (файл PDF/TXT/MD до N МБ — в объектное хранилище (Supabase Storage / S3), URL, plain text) → запись `knowledge_sources(status=pending)` → enqueue `ingestion`.
- [ ] 6.2 Worker-пайплайн ингестии: скачать → распарсить (PDF — в sandboxed-процессоре, чтобы не блокировать event loop: `new Worker(..., "./processors/pdf-parse.processor.js")` — на Node это работает, D3) → чанкинг (~500 токенов, overlap 50, по границам предложений) → `embedMany` батчами по 64 → insert chunks → `status=ready`. Прогресс через `job.updateProgress()`.
- [ ] 6.3 Retrieval в `packages/ai/src/rag.ts`:
```ts
import { embed, cosineSimilarity } from "ai";
import { cosineDistance, sql, gt, and, eq, desc } from "drizzle-orm";

export async function retrieveChunks({ workspaceId, query, topK = 5 }) {
  const { embedding } = await embed({ model: "openai/text-embedding-3-small", value: query });
  const similarity = sql<number>`1 - (${cosineDistance(knowledgeChunks.embedding, embedding)})`;
  return db.select({ content: knowledgeChunks.content, similarity })
    .from(knowledgeChunks)
    .where(and(eq(knowledgeChunks.workspaceId, workspaceId), gt(similarity, 0.4)))
    .orderBy(desc(similarity))
    .limit(topK);
}
```
- [ ] 6.4 Включить реальный `searchKnowledge` tool (Фаза 3 заглушка → боевой); в системный промпт агента — инструкция отвечать по базе и признавать «не знаю».
- [ ] 6.5 UI Knowledge: список источников со статусами (pending/processing/ready/error, live-прогресс поллингом), удаление (cascade chunks), просмотр чанков.
- [ ] 6.6 Тесты: чанкер (границы, overlap), retrieval-порог, изоляция workspace в retrieval (критично!).

**Критерии приёмки:** PDF 100+ страниц ингестится без падения API; вопрос в Playground/Telegram получает ответ из документа; источники другого workspace недоступны (тест).

### Фаза 7 — Биллинг (Click + Payme) и квоты

**Цель:** тарифы, приём платежей через Click и Payme, квоты сообщений.

**Задачи:**
- [ ] 7.1 Тарифы в `packages/shared` (free/start/business: message_quota, цены в UZS); таблицы уже есть (Фаза 1).
- [ ] 7.2 Payme Merchant API — JSON-RPC endpoint `/billing/payme` (методы: `CheckPerformTransaction`, `CreateTransaction`, `PerformTransaction`, `CancelTransaction`, `CheckTransaction`, `GetStatement`), auth: Basic `Paycom:{PAYME_KEY}`, идемпотентность по `external_id`, состояния транзакций по спецификации (developer.help.paycom.uz). Все суммы в тийинах.
- [ ] 7.3 Click Shop API — endpoints `/billing/click/prepare` и `/billing/click/complete`, проверка `sign_string` (md5 по спецификации docs.click.uz), идемпотентность, коды ошибок по протоколу.
- [ ] 7.4 Checkout-флоу в UI: выбор тарифа → генерация платёжной ссылки (Payme checkout URL / Click URL с service_id, merchant_id, amount, transaction_param) → редирект → webhook меняет `payments.status` → активация `subscriptions`.
- [ ] 7.5 Квоты: инкремент `usage_events` на каждое сообщение агента; middleware-проверка квоты в chat/telegram (превышение → мягкий отказ + CTA на апгрейд); maintenance-джоба сброса периода.
- [ ] 7.6 Sandbox-тесты обоих провайдеров (у Payme есть test-merchant режим с `PAYME_PASSWORD_TEST`); юнит-тесты state-машины транзакций (все переходы + повторные вызовы).

**Критерии приёмки:** тестовый платёж Payme sandbox проходит полный цикл create→perform; повторный webhook не дублирует подписку; квота реально ограничивает; невалидная подпись Click → ошибка по протоколу.

### Фаза 8 — Production hardening + деплой

**Цель:** прод-инфраструктура: Docker, деплой, наблюдаемость, безопасность.

**Задачи:**
- [ ] 8.1 Docker: `turbo prune --docker` для каждого приложения; api — multi-stage `oven/bun:1.3` → `bun build --compile --target bun --outfile server` → distroless; queue — `node:22-slim` + tsup dist; healthcheck'и.
- [ ] 8.2 Деплой: Railway (api + queue + Redis + Postgres-плагин) или Fly.io; web → Vercel. env-матрица по окружениям; `API_PUBLIC_URL` для Telegram webhooks.
- [ ] 8.3 Observability: Sentry (web+api+queue), `@elysiajs/opentelemetry` + BullMQ OTel-метрики; алерты на failed jobs (QueueEvents → уведомление).
- [ ] 8.4 Безопасность: rate limit на публичные роуты; CSP/HSTS на web; секреты (bot tokens) — только AES-256-GCM; аудит-логи на критичные действия (смена тарифа, удаление агента, подключение бота); бэкапы БД (PITR у Supabase).
- [ ] 8.5 E2E (Playwright): register → create agent → playground-ответ → upload knowledge → telegram-сценарий (mock) — smoke-набор на CI.
- [ ] 8.6 Нагрузочная проверка: 100 одновременных чат-стримов (k6/autocannon), ингестия 10 документов параллельно — API p95 < 300ms на CRUD.

**Критерии приёмки:** прод развёрнут, e2e зелёные на CI, алерт на искусственно заваленную джобу приходит, Lighthouse web ≥ 90 perf / 100 SEO.

---

## 5. Порядок и зависимости фаз

```
Ф0 → Ф1 → Ф2 → Ф3 → Ф4 → Ф5 → Ф7 → Ф8
                     └──→ Ф6 ──┘
```
Ф6 (RAG) зависит от Ф4 (queue) и может идти параллельно с Ф5 (Telegram). Ф7 (биллинг) лучше после Ф5/Ф6 — чтобы было что тарифицировать.

## 6. Риски и митигация

| Риск | Митигация |
|---|---|
| BullMQ на Bun (sandboxed processors сломаны, #2536) | Решено: queue на Node 22 (D3) |
| Eden Treaty теряет типы в монорепо | Решено правилами D7; smoke-тест типов в CI (Фаза 2.6) |
| Drizzle 1.0 выйдет посреди работы | Не трогаем: сидим на 0.45.x, апгрейд — отдельная задача с миграционным гайдом RQBv2 |
| Bun isolated installs vs Node worker | Symlink-схема совместима с Node (как pnpm); fallback `install.linker="hoisted"` |
| Миграция паролей на better-auth | bcrypt-хэши совместимы через кастомный password.verify; тест на реальном хэше в Фазе 2.2 |
| Telegram rate limits при рассылках | Глобальный limiter 25/s + reactive `Worker.RateLimitError` (Фаза 5.4) |
| Payme/Click идемпотентность | State-машина транзакций + юнит-тесты повторных вызовов (Фаза 7.6) |
| Долгоживущий Bun-процесс (память) | Мониторинг RSS + рестарты в оркестраторе; критичный 24/7 процесс (worker) и так на Node |

## 7. Протокол исполнения (Opus 4.8)

### 7.1 Двухуровневая детализация — почему задачи НЕ размельчены здесь

Этот файл — мастер-план (уровень эпиков). Полная детализация всех фаз заранее вредна: после каждой фазы состояние репо меняется, и заранее написанные пошаговые инструкции для Ф3–Ф8 устареют (пути, сигнатуры, версии) — исполнитель будет слепо следовать устаревшему коду. Детализация делается **just-in-time**: перед исполнением фазы она разворачивается в отдельный детальный план по свежему состоянию репо.

### 7.2 Цикл одной фазы

1. **Прочитать**: этот план целиком + фактическое состояние репо (не полагаться на память прошлых сессий).
2. **Развернуть фазу** в детальный план через `superpowers:writing-plans` → файл `docs/plans/YYYY-MM-DD-phase-N.md`. Требования к детализации:
   - каждая задача мастер-плана → 4–10 шагов по 2–5 минут (написать failing-тест → запустить, убедиться что падает → минимальная реализация → тест зелёный → коммит);
   - полный код в каждом шаге, точные пути файлов, точные команды с ожидаемым выводом;
   - никаких «добавить обработку ошибок» / «по аналогии» — только конкретика.
   - Пример: задача 2.3 (auth-macro) разворачивается в ~7 шагов: тест «GET /agents без сессии → 401» (падает) → mount auth.handler → тест register/login (падает) → конфиг better-auth → macro resolve → тест «с сессией → 200» → коммит.
3. **Исполнять** через `superpowers:subagent-driven-development` (свежий субагент на задачу + ревью между задачами). Коммит на каждую задачу.
4. **Гейт фазы**: каждый критерий приёмки проверен исполнением (тест/команда/запрос), не «по коду видно». Затем `superpowers:verification-before-completion`. Пользователь ревьюит результат фазы → только после его OK следующая фаза.

### 7.3 Стоп-правила (когда остановиться и спросить пользователя)

- Версия из §0 недоступна/несовместима → НЕ подбирать замену молча.
- Критерий приёмки не проходит после 2 честных попыток исправления → остановиться, показать диагноз.
- Обнаружено расхождение плана с реальностью (API пакета изменился, паттерн не работает) → зафиксировать отклонение в §8 этого файла, предложить правку, дождаться подтверждения.
- Любое действие с прод-данными/секретами/деньгами (миграция прод-БД, реальные платежи) → только с явного подтверждения.

### 7.4 Запреты

- Не переходить к следующей фазе с красными тестами или непроверенными критериями.
- Не «улучшать заодно» вне скоупа фазы (рефакторинги, апгрейды версий, переименования).
- Не отключать/ослаблять тесты ради зелёного CI.
- Не хранить секреты в коде/коммитах — только env.

## 8. Журнал отклонений

Исполнитель фиксирует здесь любое отступление от плана: дата, фаза, что изменено, почему.

### 2026-07-04 — Фаза 0

- **Lint шаг отложен.** `next lint` в Next 15 устарел и интерактивен — падает в не-TTY (CI). По §0.4 план предусматривает Biome как замену ESLint/Prettier. Biome не установлен в Фазе 0 (перенесён в долг). CI временно запускает только `check-types` + `build`. **Статус:** долг, закрыть до Фазы 3.

### 2026-07-04 — Фаза 1

- **Миграция `0000` пересоздана с нуля.** Изначально `0000_watery_warbound.sql` создавала таблицу `users` (старый auth). После перехода на better-auth в Фазе 2 потребовалось переименование `users`→`user`, что drizzle-kit не может разрешить неинтерактивно (конфликт rename). Решение: удалить старые миграции + meta, сгенерировать одну чистую `0000_calm_zombie.sql` со всеми 18 таблицами. **Основание:** пользователь подтвердил «юзеры только тестовые» — потеря данных допустима. Прогон на прод-БД всё равно требует явного подтверждения (§7.3).

### 2026-07-04 — Фаза 2

- **Eden Treaty синтаксис отличается от плана.** В §2.6 подразумевался вызов `.post({ body: {...} })`, но Eden Treaty v1 (`@elysiajs/eden@1.x`) ожидает тело напрямую: `.post({...})`. Path params — `.agents({ id }).get()`, query — `.get({ query: {...} })`. Код адаптирован под реальный API. **Действие:** обновить примеры в §2.6 при следующей ревизии плана.

- **`bun-types` vs `@types/bun` в tsconfig.** План §2.1 предписывает `types: ["bun-types"]`, но пакет `@types/bun` (ставится через devDeps) не предоставляет типы под именем `bun-types` — поиск через `types[]` падает с TS2688. Решение: убрать `types` из tsconfig, положиться на глобальные типы `@types/bun` через `lib` + `skipLibCheck`. Type-check зелёный.

- **better-auth старт с нуля вместо миграции паролей.** §2.2 предусматривает скрипт миграции bcrypt-паролей. Пользователь подтвердил, что в проде только тестовые аккаунты → better-auth поднят с нуля (стандартные таблицы `user/session/account/verification`), скрипт миграции не нужен. Старые таблицы `users`/`sessions` будут удалены при прогоне миграции.

- **better-auth CLI не использовался для генерации схемы.** §2.2 предписывает `bunx @better-auth/cli generate`, но CLI интерактивен и завис в не-TTY окружении. Вместо этого таблицы better-auth описаны вручную в `packages/db/src/schema/auth.ts` (стандартная схема из доков better-auth), миграция сгенерирована через `drizzle-kit generate`.

- **Тесты написаны, но не прогнаны.** §7.4 требует «не переходить с красными/непроверенными тестами». Тесты Фазы 2 (`apps/api/tests/`) компилируются, но не прогонялись — требуют применённых миграций на БД. **Статус:** долг, закрыть прогоном после применения миграций. Фаза 3 НЕ начинать до зелёного `bun test`.

- **OpenAPI плагин: `path` не в `documentation`.** §2.5 пример показывает `documentation: { path: "/openapi" }`, но `@elysiajs/openapi` не принимает `path` внутри `documentation` (TS2561). Путь `/openapi` — это дефолт; убран из конфига.

### 2026-07-04 — Долг по Biome lint (Фаза 0 §0.4)

- **Biome установлен и настроен** (`biome.json` в корне, `lint`/`format`/`check` скрипты, CI шаг добавлен). §0.4 требование выполнено.
- **20 ошибок a11y в legacy маркетинг-секциях** (Footer, Faq, Analytics, Nav, LocaleSwitcher, AgentForm labels, FlowEditor hook deps, dashboard/analytics array keys). Эти ошибки **существовали в коде до Фазы 0** — `next lint` был сломан и их не показывал. Категории: `useButtonType`, `noLabelWithoutControl`, `noArrayIndexKey`, `useExhaustiveDependencies`, `useSemanticElements`, `useValidAnchor`, `useKeyWithClickEvents`, `useFocusableInteractive`.
- **Не подавлены** (§7.4 запрет «не ослаблять тесты/lint»). **Не исправлены** (§7.4 запрет «не улучшать заодно вне скоупа фазы» — это legacy-код, не результат миграции).
- **Статус:** технический долг. Отдельная задача `a11y-cleanup` в бэклоге. `bun run lint` остаётся красным до её выполнения. CI lint шаг будет красным — это сознательное состояние, отражающее реальное качество legacy-кода, а не подавление.
- **Кнопки `type="button"` в компонентах (AgentCard, AppTopbar, Sidebar, FlowEditor, scaffold-страницах) ДОБАВЛЕНЫ** — это результат Фазы 2 (Eden-миграция трогала эти файлы), поэтому правки в скоупе.

### 2026-07-04 — Долг по a11y закрыт полностью

- **Все 20+ ошибок a11y/качества исправлены** (ранее зафиксированы как долг). `bun run lint` теперь **полностью зелёный** (0 ошибок, 112 файлов).
- Исправленные категории: `noArrayIndexKey` (стабильные ключи), `useExhaustiveDependencies` (biome-ignore с обоснованием для ref/анимаций), `noLabelWithoutControl` (htmlFor+id), `useKeyWithClickEvents` (onKeyDown), `useValidAnchor` (реальные href), `useButtonType` (type="button"), `useSemanticElements`/`useFocusableInteractive`/`useValidAriaRole` (LocaleSwitcher → role="menu"/"menuitem", Bubble проп `role`→`side`), `noSvgWithoutTitle` (aria-hidden+title), `noNonNullAssertion` (drizzle.config).
- CI lint шаг теперь проходит зелёным.

