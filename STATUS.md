# STATUS — Replyra.AI (better-than-zowy-ai)

> Точка входа для продолжения работы. Обновлено: 2026-07-17.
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
| 5 Telegram | ✅ | webhook (secret+botInfo), inbound→генерация→outbound, AES-256-GCM токены, UI. Только текст: медиа получает fallback-ответ, кнопок/команд/групп нет |
| **5e Voice (Vapi)** | 🔴 **витрина, не функция** (уточнено 2026-07-20) | Готовы и покрыты тестами ТОЛЬКО приёмник вебхука `/voice/webhook` и схема `voice_calls`/`voice_agents`. Ключ НЕ разблокирует звонок: нет UI включения голоса у агента (`POST /voice/enable` без вызывающих), нет `@vapi-ai/web`, при создании ассистента не регистрируется `serverUrl`, `vapiPhoneNumberId` не пишется ниоткуда — номера телефона нет вообще. Симулятор звонка в UI (фальшивый таймер) удалён 2026-07-20; страница «Звонки» теперь честно говорит, что канал не подключён, и показывает реальную историю из `GET /voice/calls`. Оставшееся — сборка фичи, а не конфиг |
| 6 Knowledge (RAG) | ✅ | ингестия (text/url/file+PDF), pgvector retrieval, searchKnowledge tool (проверено вживую), SSRF-гард |
| 7 Биллинг | ✅ | Click + Payme вебхуки (mock/sandbox), тарифы (`packages/shared/plans.ts`), квоты, checkout UI |
| **5b Instagram** | 🟡 **текстовый DM готов, Facebook App не создан** | Meta Graph API, OAuth-флоу, webhook (HMAC-SHA256), очереди, воркеры, UI. Только текстовый DM: сторис/комментарии/медиа/24h-окно не реализованы |
| **5c WhatsApp** | 🟡 **текстовый DM готов, Facebook App не создан** | WhatsApp Cloud API, OAuth, webhook, Send API, воркеры, UI. Общий `services/meta.ts` (HMAC) для IG+WA. Шаблонов нет → бизнес не может инициировать диалог |
| **5d Bitrix24 CRM** | ✅ **код готов** | Webhook-based (нет OAuth/Review), авто-создание лидов из всех каналов, CRM Kanban, crmLeadId идемпотентность |
| **9 Workflow Runtime** | ✅ **код готов (2026-07-18)** | Builder-графы теперь ИСПОЛНЯЮТСЯ: интерпретатор в `apps/queue/src/workers/workflow.worker.ts`, чистое ядро в `packages/shared/src/workflow.ts` (парсер, contains-DSL условий, ветвление по порядку рёбер: edge[0]=true, edge[1]=false). Ноды: ai (план-модель+RAG+квота), message ({{text}}/{{aiText}}), condition, delay (BullMQ delayed job, состояние в payload), action/api/webhook (safeFetch+SSRF-гард), handoff (`conversations.status="handoff"` → inbound-воркеры замолкают, человек владеет диалогом). `workflows.enabled` (default false, тумблер в FlowEditor, POST /workflows валидирует граф при включении), лог в `workflow_runs`/`workflow_run_steps` (миграция 0008). Все side-effects идемпотентны (`wf:{jobId}:{nodeId}`). Хук во всех 3 inbound-воркерах после квоты. Тесты: 10 воркер + 10 ядро + payload + 2 inbound |
| **8 Prod hardening** | ⬜ **следующая** | деплой, S3, мониторинг |

Все фазы 0–7 запушены в `origin/main` (`BUNYOD0987/better-than-zowy-ai`).

## План «обогнать Zowy» — прогресс (2026-07-19): ВЕБ ЗАДЕПЛОЕН + Д5/Д6

**Веб в проде: https://replyra-app.vercel.app** (Vercel-проект `replyra.ai` уже существовал; деплои блокировал git-автор `bunyod@Mac.bbrouter` → `COMMIT_AUTHOR_REQUIRED`; починено repo-локальным `git config` на GitHub-noreply). Функции в `fra1` (`1c3dd00`), Neon-проект `replyra` (Франкфурт, pg17) создан, миграции + `vector`/`pg_trgm` накатаны через `neonctl`. `AI_GATEWAY_API_KEY` уже был в Vercel-проекте — вытянут в `.env.deploy` (гитигнорен) для Render. `NEXT_PUBLIC_API_URL` перезаписан на `https://api.replyra.ai`. Регион Render запинен `frankfurt` (`e7c85da`) — ДО создания Blueprint.

Код (запушено, CI зелёный):

- **Д5#2–3** (`6cfb972`): 0 хардкод-строк вне локалей (Playground/KnowledgeManager/VoiceWidget/AgentCard; native `confirm()` → Dialog) + `scripts/check-i18n-parity.mjs` (ru=uz=en, 567 ключей) в CI. BillingManager/crm оказались уже локализованы.
- **Д6#1** (`19898e7`): lucide-иконки тренда везде (▲/▼/→ убраны), мёртвый StatCard удалён.
- **Д6#3 частично** (`a3add84`): comparison-таблица «Replyra vs сценарный бот» на лендинге (6 честных строк, r6 — намеренная ничья). Testimonials ждут реальных цитат владельца.
- **Д6#4** (`e0d6197`): RetryButton (router.refresh) на error-состояниях dashboard/agents; KB-empty с иконкой и подсказкой к ingest.
- **Д6#2** (`542f789`): аналитика на РЕАЛЬНЫХ данных — `/metrics/overview` + `/metrics/trend` по range 7/30/90, дельта из самой серии (2-я половина vs 1-я), донат каналов из реальной разбивки, демо-бейдж снят. Ключи `analyticsB.leads/conversion/cost` удалены.
- **Д6#5 частично** (`53d70a4`-ish): убран xl-даунскейл цены; stagger в Industries/Pricing уже был; каунт-ап отрезан (P2, значения нечисловые).

**Блокер — руки владельца:** Render Blueprint (New+ → Blueprint → репо → Apply, поля пустыми — env заполню через API из `.env.deploy`), Upstash Redis URL, DNS `replyra.ai` (где куплен — неизвестно). Обсуждался Hetzner: решение — запуск на Render, Hetzner как пост-запусковая миграция api+worker+Redis (CX33). Старый free-сервис `better-than-zowy-ai` на Render надо удалить. Демо-KB сеять ПОСЛЕ регистрации владельца в проде (сидеру нужен существующий user).

## План «обогнать Zowy» — прогресс (2026-07-18, вечер)

План: `docs/plans/2026-07-18-beat-zowy.md`. Сделано сегодня (запушено, CI **впервые зелёный**):

- **CI разблокирован** (`63b4375`): 49 «Eden-ошибок» в web оказались отравлением App-типа через `let adminBoard: any` (Bull Board) — один `any` в `.use()` коллапсировал typeof app. + Redis-сервис в CI для интеграционного теста queues (`2c22d14`).
- **Д1 (код)** — был готов ранее: pgvector-bootstrap, Upstash-гейт, cookies, render.yaml ×2 Starter, Sentry, CI.
- **Д3#3 + Д2#5** (`e64a57b`): публичный `/demo/ask` (белый список вопросов, 10/IP/день + 200/день глобально, кэш 1ч, maxOutputTokens) + `scripts/seed-demo.ts` (демо-KB «Barakat» через боевой chunk→embed→pgvector; печатает `DEMO_WORKSPACE_ID`).
- **Д3#2** (`3593f4a`): живое RAG-демо в хиро вместо декоративных пузырей (fallback «пример ответа» пока API не задеплоен).
- **Д3#4–5** (`b41c1be`): честность каналов — IG/WA connect-UI за `NEXT_PUBLIC_META_CHANNELS_READY` («Скоро / на проверке в Meta»), лендинг больше не обещает «везде и сразу». Voice на лендинге и так не продавался (ключи pricing.voice мертвы).
- **Д4#2** (`37137b8`): секция «по документам, а не по сценарию» (сценарный бот vs Replyra).
- **Д4#3** (`718c3d3`): Bitrix24 в hero.sub + 4-я метрика.
- **Д5#4** (частично): cyrillic-сабсеты Inter/JetBrains Mono (Space Grotesk кириллицу не имеет — ждёт бренд-решения Д5#1).

**Блокер критического пути — Д1#1/Д2 (руки владельца):** аккаунты Neon/Upstash/Render/Vercel, DNS replyra.ai, AI_GATEWAY_API_KEY, секреты, Meta App (портфолио создано, App — нет). Сайт не задеплоен (`replyra.ai` → 000).

**Осталось из моего кода:** Д3#1 скриншоты продукта (нужен живой app), Д5#1 бренд-унификация (решение за владельцем), Д5#2–3 локализация 6 компонентов + ключи, Д6 целиком (KPI-компонент, реальная аналитика, social-proof, empty-states), Д7 QA.

## Аудит каналов (2026-07-17)

Починено в этой ветке:

- **OAuth CSRF в IG + WA** — `state` генерировался, но не проверялся: колбэк доверял `workspaceId` из URL, что позволяло привязать чужой аккаунт в произвольный workspace. Теперь `state` — непрозрачный одноразовый nonce, привязка лежит в Redis (`services/oauth-state.ts`), колбэк вообще не читает workspace из URL.
- **Meta-переменные в `render.yaml`** — их не было ни одной, на проде IG/WA не поднялись бы независимо от App Review. Плюс `WHATSAPP_OAUTH_REDIRECT_URL` не был описан в `.env.example` (молча падал на localhost).
- **Идемпотентность вебхуков** — TG (`update_id`), IG (`mid`), WA (`id`). Ретрай провайдера больше не создаёт второй AI-ответ и второе списание квоты. Добавлен фильтр `is_echo` для IG.
- **Немедиа-сообщения в TG** — раньше `allowed_updates:["message"]` доставлял фото/голос, а `on("message:text")` их не ловил: вебхук отвечал 200, клиент получал тишину. Теперь catch-all → fallback-ответ без вызова AI.
- **Длинные ответы** — нарезка (TG 4096, Meta 1000) в `packages/shared/src/chunk.ts`. Раньше >4096 → GrammyError 400 → 5 ретраев → потеря.
- **Реконнект** — IG `onConflictDoUpdate` вместо голого insert; TG переиспользует строку и откатывает её при провале `setWebhook` (раньше оставалась «active» без вебхука).
- **UI** — TelegramConnect различает `invalid_token` / `setwebhook_failed` / `connect_failed` вместо одного «токен неверный».

Проверено 2026-07-17: `FB_APP_ID`, `FB_APP_SECRET`, `META_VERIFY_TOKEN` — **пустые**. Facebook App не зарегистрирован, заявка в App Review **не подавалась**. Формулировка «ждёт App Review» вводила в заблуждение: ждать нечего, пока не создан App. Порядок: создать Facebook App → заполнить креды → Business Verification → App Review на `instagram_manage_messages` / `whatsapp_business_messaging`.

Осталось открытым:

- ~~Нет send-ledger для IG/WA~~ — закрыто 2026-07-19: таблицы `instagram_outbound_sends` / `whatsapp_outbound_sends` (миграция 0009) + резюм с первого неотправленного чанка; inbound→outbound теперь с детерминированным jobId; `/accounts/verify` привязан к workspace вызывающего.
- Нет `expiresAt` и refresh-джобы для IG-токенов (~60 дней) → аккаунт тихо отваливается.
- Не реализовано: кнопки/inline-клавиатуры, команды, typing, `parse_mode`, группы, сторис/комментарии→DM, 24h-окно и WA-шаблоны.
- 1С / МойСклад / Billz — интеграций нет (у Zowy заявлены).
- `apps/queue`: 3 теста падают в общем прогоне из-за коллизии глобальных `mock.module("@replyra/db")` между файлами (по отдельности проходят). Проблема была до этой ветки.

**Фаза 7 (биллинг) — mock/sandbox:** state-machine платежей + идемпотентность + подписи готовы к проду, но реальных мерчант-ключей Click/Payme нет. Тест-креды в `.env` (`CLICK_SECRET_KEY`, `PAYME_KEY` и др.). Живой sandbox-цикл — когда будут ключи от Click/Payme.

**Фаза 5b (Instagram) — код готов, Facebook App ещё не зарегистрирован:** полный пайплайн (OAuth → encrypted Page token → webhook с HMAC-SHA256 подписью → очередь `instagram-inbound` → AI+RAG → очередь `instagram-outbound` → Send API) реализован и проходит type-check. Реальные DM от пользователей придут только после регистрации Facebook App + App Review (доступ к `instagram_manage_messages`). До этого работает в режиме тестеров App (dev). Креды в `.env`: `FB_APP_ID`, `FB_APP_SECRET`, `IG_OAUTH_REDIRECT_URL`.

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
