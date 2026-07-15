# STATUS — Replyra.AI (better-than-zowy-ai)

> Точка входа для продолжения работы. Обновлено: 2026-07-10.
> Мастер-план: `PLAN_V2.md`. Детальные планы фаз + журналы решений: `docs/plans/2026-07-0X-phase-N.md` (§8 в каждом — что и почему отклонили).

## Где мы сейчас

| Фаза | Статус | Что сделано |
|---|---|---|
| 0 Монорепо | ✅ | Turborepo + Bun, `apps/{web,api,queue}`, `packages/{db,ai,queues,shared,config}` |
| 1 `packages/db` | ✅ | Drizzle-схема (19 таблиц), миграции, pgvector |
| 2 `apps/api` | ✅ | Elysia + better-auth + Eden Treaty |
| 3 `packages/ai` + чат | ✅ | ToolLoopAgent, стриминг `/chat`, Playground (проверено вживую) |
| Next 16 upgrade | ✅ | next 16.2.10 + React 19.2, middleware→proxy |
| 4 `apps/queue` | ✅ | BullMQ worker (Node), Bull Board `/admin/queues`, graceful shutdown |
| 5 Telegram | ✅ | webhook (secret+botInfo), inbound→генерация→outbound, AES-256-GCM токены, UI |
| 6 Knowledge (RAG) | ✅ | ингестия (text/url/file+PDF), pgvector retrieval, searchKnowledge tool (проверено вживую), SSRF-гард |
| 7 Биллинг | ✅ | Click + Payme вебхуки (mock/sandbox), тарифы (`packages/shared/plans.ts`), квоты, checkout UI |
| **5b Instagram** | 🟡 **код готов, ждёт App Review** | Meta Graph API, OAuth-флоу, webhook (HMAC-SHA256), очереди, воркеры, UI |
| **5c WhatsApp** | 🟡 **код готов, ждёт App Review** | WhatsApp Cloud API, OAuth, webhook, Send API, воркеры, UI. Общий `services/meta.ts` (HMAC) для IG+WA |
| **5d Bitrix24 CRM** | ✅ **код готов** | Webhook-based (нет OAuth/Review), авто-создание лидов из всех каналов, CRM Kanban, crmLeadId идемпотентность |
| **8 Prod hardening** | ⬜ **следующая** | деплой, S3, мониторинг |

Все фазы 0–7 запушены в `origin/main` (`BUNYOD0987/better-than-zowy-ai`).

**Фаза 7 (биллинг) — mock/sandbox:** state-machine платежей + идемпотентность + подписи готовы к проду, но реальных мерчант-ключей Click/Payme нет. Тест-креды в `.env` (`CLICK_SECRET_KEY`, `PAYME_KEY` и др.). Живой sandbox-цикл — когда будут ключи от Click/Payme.

**Фаза 5b (Instagram) — код готов, ждёт внешнего App Review у Meta:** полный пайплайн (OAuth → encrypted Page token → webhook с HMAC-SHA256 подписью → очередь `instagram-inbound` → AI+RAG → очередь `instagram-outbound` → Send API) реализован и проходит type-check. Реальные DM от пользователей придут только после регистрации Facebook App + App Review (доступ к `instagram_manage_messages`). До этого работает в режиме тестеров App (dev). Креды в `.env`: `FB_APP_ID`, `FB_APP_SECRET`, `IG_OAUTH_REDIRECT_URL`.

Все фазы 0–7 запушены в `origin/main` (`BUNYOD0987/better-than-zowy-ai`).

**Фаза 7 (биллинг) — mock/sandbox:** state-machine платежей + идемпотентность + подписи готовы к проду, но реальных мерчант-ключей Click/Payme нет. Тест-креды в `.env` (`CLICK_SECRET_KEY`, `PAYME_KEY` и др.). Живой sandbox-цикл — когда будут ключи от Click/Payme.

## Как поднять локально

Нужно: **Bun 1.3+**, **Node 22+** (воркер), **Postgres 17 + pgvector**, **Redis 7**.

```bash
bun install

# 1) .env — НЕ в git (секреты). Скопировать шаблон в 4 места:
cp .env.example .env
cp .env.example apps/api/.env
cp .env.example apps/queue/.env
cp .env.example apps/web/.env
# затем заполнить реальными значениями (см. .env.example). Генерация:
#   BETTER_AUTH_SECRET: openssl rand -base64 32
#   ENCRYPTION_KEY:     openssl rand -hex 32
#   AI_GATEWAY_API_KEY: из Vercel AI Gateway
# apps/web/.env достаточно NEXT_PUBLIC_API_URL + DATABASE_URL.

# 2) БД: создать + включить pgvector + мигрировать
createdb replyra
psql -d replyra -c "CREATE EXTENSION IF NOT EXISTS vector;"   # ДО миграции (0000 использует vector type)
bun db:migrate

# 3) запуск
bun dev                          # web :3000 + api :3011 (turbo)
# воркер отдельно (Node, не Bun):
cd apps/queue && bun run dev

# первый пользователь: зарегистрироваться в UI (/uz/signup) — workspace создаётся авто-хуком
```

Порты закреплены на **3011** (api) / **3000** (web) в `.env`.

## Проверка (всё зелёное на момент хендоффа)

```bash
bunx turbo check-types    # 7/7
bun run lint              # 0
bunx turbo build          # 2/2
# интеграционные (нужен запущенный api :3011 + воркер):
cd apps/api && API_URL=http://localhost:3011 bun test    # 21/21
```

## Что осталось незакрытым (долги — см. §8 планов)

- **Живые e2e требуют внешних ресурсов:**
  - Telegram: реальный бот-токен от @BotFather + публичный HTTPS-туннель (cloudflared/ngrok на :3011) + `API_PUBLIC_URL`. Логика проверена mock-webhook'ом + полным прогоном пайплайна (Gemini отвечает, только доставка в TG требует реального токена).
  - Биллинг (фаза 7): sandbox-креды Payme (`PAYME_PASSWORD_TEST`) + Click (`service_id`/`merchant_id`).
- **Хранилище файлов knowledge — локальный диск `.data/knowledge/`** (dev). Прод → S3/Supabase Storage.
- **PDF-парсинг inline (unpdf), не sandboxed-процессор.** Оптимизация под нагрузку — позже.
- **Bull Board admin-гард через `ADMIN_EMAILS`** (нет системы ролей). Заменить на better-auth organization-плагин.
- **Голос — вне скоупа** (D12, пост-MVP).

## Архитектурные заметки для контекста

- Воркер `apps/queue` — на **Node** (D3: BullMQ sandboxed processors на Bun сломаны). `tsx` в dev, `tsup` в prod. `.env` грузится через `node --env-file-if-exists`.
- `@replyra/*` пакеты экспортят **TS-исходники** (`exports: "./src/index.ts"`); tsup воркера инлайнит их (`noExternal`), third-party — external.
- Eden-клиент (web) шлёт куку через `credentials: "include"` (кросс-порт 3000→3011).
- RAG включается динамически: `ragEnabled = hasKnowledge(workspaceId)` (есть `status='ready'` источник).
- Изоляция workspace в retrieval — критично, покрыто тестом (`apps/api/tests/knowledge.test.ts`).
