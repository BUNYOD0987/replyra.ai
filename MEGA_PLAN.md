# МЕГА-ПЛАН: DAVR Voice — AI-голосовые агенты для Узбекистана (лучше zowy.ai)

> **Срок MVP:** ~5 недель (готов к первым клиентам)
> **Full production:** +4–6 недель
> **Языки:** UZ (латиница) / RU / EN
> **Runtime:** Bun (не Node)
> **Цель:** сайт + платформа, **функциональнее и быстрее** zowy.ai, заточенная под UZ-рынок.

---

## 1. Контекст — зачем и почему выиграем

**Слабости zowy.ai (из публичного анализа):**
- React SPA → медленный first paint, контент в JS, слабый SEO.
- i18n: узбекский часто автоперевод, не first-class.
- Платежи не под UZ (Click/Payme/Uzcard/Humo).
- Хостинг вне UZ → риск нарушения **ЗРУ-547** (локализация ПДн граждан РУз).
- Узбекская речь (STT/TTS) — слабое место рынка.

**Наши 7 преимуществ (100% лучше):**
1. **Bun + Elysia + Astro (SSG)** — скорость, SEO top, LCP < 1.5с. Elysia быстрее Node-фреймворков; Eden Treaty = типобезопасный API без boilerplate.
2. **Нативный i18n** uz/ru/en — узбекский как first-class (носитель на ревью).
3. **Локальные платежи**: Click, Payme, Uzcard, Humo + Stripe (en).
4. **ЗРУ-547 ready**: опция хостинга в UZ + шифрование ПДн → killer для B2B.
5. **Узбекский голос**: нативный STT/TTS — редкость.
6. **Telegram-first**: Telegram = №1 мессенджер UZ.
7. **Современный UX**: drag-n-drop IVR, реалтайм-дашборд, аналитика, playground.

---

## 2. Архитектура

```
                ┌───────────────────────────────────────────┐
                │                   КЛИЕНТ                    │
   ┌────────────┴────────────┐              ┌─────────────────┴─┐
   │ Astro SSG (лендинг)     │              │ Vite + React (каб) │
   │ SEO, статика, CDN       │              │ SPA, Eden Treaty   │
   └────────────┬────────────┘              └─────────────────┬─┘
                │           HTTPS / Eden Treaty                │
                └──────────────────────┬──────────────────────┘
                                       ▼
                      ┌────────────────────────────┐
                      │   Elysia API (Bun)          │
                      │   routes · plugins · svc    │
                      └───┬──────────┬──────────┬───┘
                          │          │          │
              ┌───────────▼──┐ ┌─────▼─────┐ ┌──▼──────────┐
              │ PostgreSQL   │ │ Redis     │ │ Voice (Vapi)│
              │ + Drizzle    │ │ sessions, │ │ STT/TTS/LLM │
              │              │ │ queues    │ │             │
              └──────────────┘ └───────────┘ └──┬──────────┘
                                                 │
                                  ┌──────────────┴──────────────┐
                                  │ Telephony (SIP +998)        │
                                  │ CRM (amoCRM/Битрикс/1C/TG)  │
                                  │ Payments (Click/Payme)      │
                                  └─────────────────────────────┘
```

**3 приложения (Bun workspaces monorepo):**
- `apps/api` — Elysia backend.
- `apps/dashboard` — Vite + React SPA (кабинет).
- `apps/landing` — Astro SSG (маркетинг + SEO).

**Связь front↔api:** Eden Treaty — типобезопасные RPC-вызовы, типы автогенерируются из Elysia-роутов.

---

## 3. Технологический стек

| Слой | Технология | Почему |
|------|-----------|--------|
| Runtime | **Bun** | быстрый, native TS, встроенный bundler/test/SQLite |
| Backend | **ElysiaJS** | скорость, type-safe schemas, плагины, middleware |
| API client | **Eden Treaty** | end-to-end типобезопасность |
| Frontend (кабинет) | **React 18 + Vite** | быстро, HMR, огромная экосистема |
| Frontend (лендинг) | **Astro** (SSG) | SEO, статика, island-компоненты |
| UI | **Tailwind CSS + shadcn/ui** + Framer Motion | быстро, не шаблонно |
| IVR | **React Flow** | drag-n-drop графы |
| i18n | **i18next + react-i18next** | uz/ru/en |
| БД | **PostgreSQL + Drizzle ORM** | типы, миграции, self-host UZ |
| Auth | **Lucia Auth** (Elysia session) или JWT | простота, контроль |
| Кэш/очереди | **Redis (ioredis)** / Upstash | rate limit, jobs, сессии |
| Voice engine | **Vapi** или **Retell AI** (MVP) | экономит 3–4 недели |
| STT/TTS | Vapi/Retell + узб. модели (Piper/Whisper/ElevenLabs) | узбекская речь |
| LLM | AI SDK / Vercel AI Gateway → Claude/GPT | fallback, observability |
| Платежи | **Click, Payme, Uzcard/Humo** + Stripe (en) | локально + глобально |
| CRM | amoCRM, Битрикс24, 1С, HubSpot, Telegram | рынок UZ |
| Реалтайм | WebSocket (Elysia `@/ws`) | live-статус звонков |
| Мониторинг | Sentry + Better Stack | ошибки, perf |
| Хостинг | **Fly.io / Railway / VPS** (Bun) → UZ-сервер (ЗРУ-547) | тривиально self-host |

---

## 4. Структура проекта

```
davr-voice/                       # Bun workspaces monorepo
├── apps/
│   ├── api/                      # Elysia backend
│   │   ├── src/
│   │   │   ├── routes/
│   │   │   │   ├── auth.ts       # login/register/logout/session
│   │   │   │   ├── billing.ts    # plans, minutes, invoices
│   │   │   │   ├── agents.ts     # CRUD агентов
│   │   │   │   ├── ivr.ts        # CRUD сценариев IVR
│   │   │   │   ├── calls.ts      # история, записи, саммари
│   │   │   │   ├── webhooks.ts   # Vapi/Click/Payme/CRM events
│   │   │   │   ├── integrations.ts
│   │   │   │   └── analytics.ts
│   │   │   ├── plugins/
│   │   │   │   ├── auth.ts       # session guard
│   │   │   │   ├── rateLimit.ts
│   │   │   │   ├── cors.ts
│   │   │   │   └── i18n.ts
│   │   │   ├── services/
│   │   │   │   ├── vapi.ts       # voice engine
│   │   │   │   ├── click.ts      # платежи
│   │   │   │   ├── payme.ts
│   │   │   │   ├── amocrm.ts
│   │   │   │   ├── telegram.ts
│   │   │   │   └── stt-tts.ts    # узб. речь
│   │   │   ├── db/               # drizzle client
│   │   │   └── index.ts          # app.listen
│   │   └── package.json
│   ├── dashboard/                # Vite + React (кабинет)
│   │   ├── src/
│   │   │   ├── pages/
│   │   │   │   ├── Dashboard.tsx
│   │   │   │   ├── Agents.tsx
│   │   │   │   ├── IvrBuilder.tsx
│   │   │   │   ├── Calls.tsx
│   │   │   │   ├── Billing.tsx
│   │   │   │   ├── Integrations.tsx
│   │   │   │   └── Settings.tsx
│   │   │   ├── components/
│   │   │   │   ├── ui/           # shadcn
│   │   │   │   └── ivr-builder/  # React Flow
│   │   │   ├── lib/eden.ts       # Eden Treaty клиент
│   │   │   └── i18n/             # uz/ru/en
│   │   └── package.json
│   └── landing/                  # Astro SSG (маркетинг + SEO)
│       └── src/pages/
├── packages/
│   ├── db/                       # Drizzle schema + миграции
│   │   ├── schema/
│   │   │   ├── users.ts
│   │   │   ├── workspaces.ts
│   │   │   ├── agents.ts
│   │   │   ├── ivr_flows.ts
│   │   │   ├── calls.ts
│   │   │   ├── subscriptions.ts
│   │   │   └── integrations.ts
│   │   └── migrations/
│   └── shared/                   # общие типы api↔front
├── i18n/                         # uz.json, ru.json, en.json
├── public/
├── docs/
├── package.json                  # workspaces
└── bunfig.toml
```

---

## 5. Модель данных (основные таблицы)

```sql
users(id, email, phone, name, role, locale, created_at)
workspaces(id, name, owner_id, plan, minutes_balance, created_at)
workspace_members(workspace_id, user_id, role)        -- owner/admin/agent/viewer
agents(id, workspace_id, name, language, voice_id,
       system_prompt, temperature, tools_json, created_at)
ivr_flows(id, workspace_id, agent_id, nodes_json, edges_json, version)
calls(id, workspace_id, agent_id, direction, phone,
      status, duration, recording_url, transcript, summary_json,
      sentiment, started_at)
subscriptions(id, workspace_id, plan, status, minutes_quota, period_end)
payments(id, subscription_id, provider, amount, currency, status, external_id)
integrations(id, workspace_id, type, credentials_encrypted, config_json)
audit_logs(id, workspace_id, actor_id, action, payload, created_at)
```

**Безопасность:** паролиargon2, `credentials_encrypted` (AES-256-GCM), записи звонков в приватном storage с signed URLs, RLS-логика в сервисном слое (workspace isolation).

---

## 6. API-роуты (Elysia)

```
POST   /auth/register            POST   /auth/login
POST   /auth/logout              GET    /auth/session
GET    /workspaces               POST   /workspaces
GET    /agents                   POST   /agents
PUT    /agents/:id               DELETE /agents/:id
POST   /agents/:id/test          (playground: текст/голос)
GET    /ivr                      POST   /ivr
PUT    /ivr/:id                  GET    /ivr/:id
GET    /calls                    GET    /calls/:id
GET    /calls/:id/recording
GET    /analytics/overview
GET    /billing/plans            POST   /billing/subscribe
POST   /billing/click/callback   POST   /billing/payme/callback
GET    /integrations             POST   /integrations/:type
POST   /webhooks/vapi            POST   /webhooks/amocrm
WS     /realtime                 (live статус звонков)
```

---

## 7. План по неделям (детальный)

### Неделя 1 — Foundation + Marketing-сайт
**Задачи:**
- `bun init`, workspaces monorepo (apps/api, apps/dashboard, apps/landing).
- Elysia: базовый сервер, CORS, error handler, env config.
- Vite + React: шелл кабинета, роутинг (TanStack Router), shadcn/ui setup.
- Astro: лендинг (hero, фичи, тарифы, кейсы, FAQ, CTA), SSG build.
- Tailwind + дизайн-система (токены, типографика, палитра, тёмная тема).
- i18next uz/ru/en — **носитель узбекского на ревью** (не автоперевод).
- Drizzle + Postgres: подключение, первые миграции (users, workspaces).
- SEO: sitemap, robots, OG-изображения, favicon, hreflang.
- Деплой: Elysia → Fly.io/VPS; Astro-статика → CDN.

**Результат:** лендинг онлайн на 3 языках, SEO top, базовый API жив.

### Неделя 2 — Auth + Биллинг + Кабинет
**Задачи:**
- Lucia Auth: register/login/logout, сессии, email/телефон/Google, magic link, 2FA.
- Multi-tenant: workspace isolation, роли (owner/admin/agent/viewer), приглашения.
- Биллинг: тарифы, минуты, квоты. Endpoints + интеграция **Click + Payme** (UZ), Stripe (en).
- Dashboard layout: сайдбар, нав, бейджи, переключатель локали/темы.
- Страницы: дашборд, биллинг, команда, настройки.
- Eden Treaty wiring front↔api.

**Результат:** пользователь регистрируется, оплачивает через Click/Payme, видит кабинет.

### Неделя 3 — Конструктор AI-агентов + IVR
**Задачи:**
- CRUD агентов: имя, язык, голос, системный промпт, температура, инструменты.
- **Drag-n-drop IVR конструктор** (React Flow): узлы — приветствие, меню (DTMF/голос), условие, перевод на оператора, API-вызов, сбор данных, завершение.
- Playground: тест агента текстом и голосом прямо в браузере (через Vapi test endpoint).
- Версионирование сценариев, черновики.

**Результат:** пользователь создаёт агента + IVR-сценарий, тестирует без звонка.

### Неделя 4 — Voice pipeline + Телефония
**Задачи:**
- Интеграция **Vapi/Retell**: создание assistant из конфига агента, привязка номера.
- Подключение номеров **+998** (локальный SIP-провайдер).
- Входящие/исходящие звонки.
- **Узбекский голос**: выбор/дообученная TTS, STT под узб. речь.
- Запись звонка → приватный storage (signed URL).
- Транскрипция + LLM-саммари (Claude/GPT через AI Gateway).
- Webhooks Vapi → сохранение звонка, метрик, саммари в БД.
- WS `/realtime` — live-статус звонка в дашборде.

**Результат:** end-to-end звонок на узб./рус./англ., запись, транскрипт, саммари в кабинете.

### Неделя 5 — Интеграции + Аналитика + Безопасность + Релиз
**Задачи:**
- Интеграции: **Telegram-бот** (приём/ответ), amoCRM, Битрикс24 (webhooks/API).
- Аналитика: история звонков, конверсия, sentiment, средняя длительность, загрузка, графики.
- **Безопасность:** rate limiting, аудит-логи, шифрование записей и кредов (AES-256-GCM), 2FA, CSP/HSTS, signed URLs, валидация webhook-подписей (Click/Payme).
- **ЗРУ-547 aware:** документ о локализации ПДн, план миграции на UZ-сервер, согласие на обработку ПДн.
- QA: e2e (Playwright), перф (Lighthouse > 90), i18n-тесты, нагрузочный тест голоса.
- Продакшен-деплой, домен, SSL, мониторинг (Sentry), бэкапы БД.
- Демо-видео, документация, онбординг для первого клиента.

**Результат:** MVP в проде, готов к первым платящим клиентам.

---

## 8. Чек-лист функционального превосходства над zowy

- [x] SSR/SSG (Astro) → быстрее, SEO лучше
- [x] Нативный uz/ru/en i18n
- [x] Click/Payme/Uzcard/Humo платежи
- [x] Узбекский голос (STT/TTS)
- [x] Telegram-бот + интеграции
- [x] Визуальный IVR конструктор (React Flow)
- [x] Playground для теста агента
- [x] Реалтайм-аналитика + sentiment
- [x] Multi-tenant + роли
- [x] ЗРУ-547 ready (UZ-хостинг опция)
- [x] Автообзвон (массовый прозвон базы)
- [x] Запись + транскрипт + LLM-саммари
- [x] WS live-статус звонков
- [ ] White-label реселлерам (post-MVP)
- [ ] Моб. приложение для агентов (post-MVP)

---

## 9. Честные ограничения (что НЕ влезет в 5 недель)

⚠️ **5 недель = MVP, готов к первым клиентам, но не full parity со всеми фичами zowy.**
- Свой SIP-bridge (вместо Vapi/Retell) → +4–6 недель. Берём готовый engine.
- Полный набор CRM (1С, HubSpot) → post-MVP.
- Mobile app → post-MVP.
- ЗРУ-547 полный compliance (UZ-сервер, сертификация) → post-MVP, юрист.
- Кастомная дообученная узб. TTS → +2–3 нед; MVP = лучшие готовые модели.

**"100% лучше за месяц"** = реально по UX/скорости/i18n/локализации/безопасности. По глубине фич — MVP, который масштабируем.

---

## 10. Риски и митигация

| Риск | Митигация |
|------|-----------|
| Не уложиться в 5 недель | Жёсткий scope MVP; готовый voice engine (Vapi/Retell) |
| Узб. голос низкого качества | MVP — лучшие готовые модели; дообучать post-MVP |
| Click/Payme долго подключать | Запустить merchant-аккаунты на неделе 1 |
| ЗРУ-547 compliance | Юрист параллельно; MVP на Fly.io, миграция UZ post-MVP |
| Телефония UZ | Подключить SIP-провайдера на неделе 1 |
| Eden/типы ломают dev | Контракт-тесты на роутах |
| Vapi лимиты/даун | Fallback на Retell; retry + очередь |

---

## 11. Деплой и ops

- **API (Elysia):** Docker-образ Bun → Fly.io / Railway / VPS. Healthcheck, autoscale.
- **Dashboard (Vite):** статика → CDN (Vercel/Cloudflare Pages).
- **Landing (Astro):** статика → CDN.
- **Postgres:** managed (Neon/Supabase) MVP → self-host UZ post-MVP.
- **Redis:** Upstash (serverless) → self-host post-MVP.
- **Бэкапы:** ежедневные + PITR.
- **CI/CD:** GitHub Actions → build/test/deploy. Preview-окружения.
- **Мониторинг:** Sentry (ошибки), Better Stack (uptime), логи (Loki/Logtail).

---

## 12. Метрики успеха

- Lighthouse: Performance > 90, SEO = 100.
- LCP < 1.5с, INP < 200мс.
- Рабочий звонок end-to-end (uz/ru/en) с записью + саммари.
- API p95 < 200мс (кроме voice webhooks).
- ≥ 1 платящий пилотный клиент за месяц.
- Тесты: e2e на auth, биллинг, создание агента, звонок.

---

## 13. Решения по умолчанию (если не ответишь — стартую с них)

| Параметр | Значение по умолчанию |
|----------|----------------------|
| Лендинг | Astro SSG (вариант А) |
| Кабинет | React + Vite |
| Voice engine | Vapi |
| Auth | Lucia |
| Хостинг MVP | Fly.io / VPS |
| Хостинг UZ (ЗРУ-547) | post-MVP |
| Узб. голос | готовые модели, дообучение post-MVP |

---

## 14. Что нужно от тебя (блокеры старта)

1. **Кабинет zowy** — скрины/видео после входа (иначе клон по аналогии).
2. Voice engine: Vapi/Retell ок?
3. SIP/номера +998 есть? Провайдер?
4. Merchant Click/Payme есть?
5. Команда: один / 2–3 чел?
6. Хостинг: Fly.io/VPS сейчас, UZ позже ок?
7. Бренд: имя, домен, цвета, логотип?
8. Узб. голос: готовые модели ок на MVP?

**Ответь — стартую неделю 1.**
