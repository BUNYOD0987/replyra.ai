# МЕГА-ПЛАН: Платформа AI-голосовых агентов (лучше zowy.ai) для рынка Узбекистана

> Кодовое имя: **DAVR Voice** (рабочее)
> Срок: **~5 недель** (MVP, готов к продаже) → затем 4–6 нед до full production
> Языки: **UZ (латиница) / RU / EN**
> Цель: сайт + платформа **функциональнее и быстрее** zowy.ai, заточенная под UZ-рынок.

---

## 0. Контекст и почему это сработает

**Проблема zowy.ai:**
- React SPA → слабый SEO, медленный first paint, контент в JS.
- i18n: uz часто автоперевод, не нативный.
- Платежи не заточены под UZ (Click/Payme/Uzcard/Humo).
- Хостинг вне UZ → **нарушение ЗРУ-547** (локализация ПДн граждан РУз).
- Узбекская речь (STT/TTS) — слабое место рынка.

**Наше преимущество (100% лучше):**
1. **Bun + Elysia + Astro (SSG)** → мгновенная загрузка, SEO top, LCP < 1с. Elysia быстрее Node-фреймворков; Eden Treaty = типобезопасный API без boilerplate. Их SPA обгоняем по скорости и DX.
2. **Нативный i18n** uz/ru/en — узбекский как first-class.
3. **Локальные платежи**: Click, Payme, Uzcard, Humo.
4. **Соответствие ЗРУ-547**: опция хостинга в UZ (Datacenter UZ / Uzcloud) + шифрование ПДн → killer-фича для B2B.
5. **Узбекский голос**: нативный STT/TTS (дообученные модели) — редкость на рынке.
6. **Telegram-first** интеграции (Telegram = №1 мессенджер в UZ).
7. **Современный UX**: drag-n-drop IVR конструктор, реалтайм-дашборд, аналитика.

---

## 1. Технологический стек

| Слой | Технология | Почему |
|------|-----------|--------|
| Runtime | **Bun** | быстрый, native TS, встроенный bundler/test/SQLite |
| Backend | **ElysiaJS** (на Bun) | скорость, type-safe schemas, плагины, middleware |
| API client | **Eden Treaty** | end-to-end типобезопасные вызовы (no REST boilerplate) |
| Frontend | **React + Vite** (SPA) на Bun | быстро, просто, HMR |
| UI | **Tailwind CSS + shadcn/ui** + Framer Motion | быстро, красиво, не шаблонно |
| i18n | **i18next + react-i18next** | uz/ru/en |
| SEO (лендинг) | **Astro** (SSG) рядом с Elysia, отдаёт статичные страницы | SPA-кабинет + SEO-лендинг одновременно |
| БД + Auth | **PostgreSQL + Drizzle ORM** (миграции, типы) + Lucia Auth (или Elysia session) | type-safe, self-hostable в UZ |
| Очереди/кэш | **Redis (ioredis)** / Upstash | rate limit, jobs, сессии |
| Voice engine | **Vapi** или **Retell AI** (MVP) → позже свой pipeline | экономит 3–4 недели |
| STT/TTS | Vapi/Retell built-in + узб. модели (Piper/ElevenLabs/Whisper) | узбекская речь |
| LLM | AI SDK / Vercel AI Gateway → Claude/GPT | fallback, observability |
| Платежи | **Click, Payme, Uzcard/Humo** + Stripe (en) | локально + глобально |
| CRM | amoCRM, Битрикс24, 1С, HubSpot, Telegram | рынок UZ |
| Мониторинг | Sentry + Better Stack | ошибки, perf |
| Хостинг | **Fly.io / Railway / VPS** (один Bun-процесс) → UZ-сервер для ЗРУ-547 | Elysia тривиально self-host, не нужен Node |

---

## 2. Реалистичный скоп за 5 недель (MVP)

### Неделя 1 — Foundation + Marketing-сайт
- Инит **Bun + Elysia** (API), **Vite + React** (кабинет), **Astro** (лендинг SSG). Monorepo.
- Tailwind, shadcn/ui, i18next (uz/ru/en), Eden Treaty wiring.
- Дизайн-система: токены, типографика, палитра, тёмная тема.
- **Лендинг** (Astro SSG): hero, фичи, тарифы, кейсы, FAQ, CTA → мгновенно + SEO.
- Локализация uz/ru/en (не автоперевод — носитель узбекского на ревью).
- PostgreSQL + Drizzle: схема, миграции.
- Аналитика, sitemap, robots, OG-изображения, favicon.
- Деплой: Elysia на Fly.io/VPS, Astro-статика на CDN/Vercel.

### Неделя 2 — Auth + Биллинг + Кабинет
- **Lucia Auth** (или Elysia session/JWT): email/телефон/Google, magic link, 2FA.
- Multi-tenant: workspace, роли (owner/admin/agent/viewer).
- Биллинг: подписки, минуты, квоты. Elysia endpoints + **Click + Payme** (UZ), Stripe (en).
- Layout кабинета (React/Vite): сайдбар, навигация, бейджи, локаль-переключатель.
- Страницы: дашборд, биллинг, команда, настройки. Eden Treaty → API.

### Неделя 3 — Конструктор AI-агентов + IVR
- CRUD агентов: имя, голос, язык, системный промпт, температура, инструменты.
- **Drag-n-drop IVR конструктор** (React Flow): узлы (приветствие, меню, условие, перевод на оператора, API-вызов, сбор данных).
- Playground: тест агента текстом/голосом прямо в браузере.
- Версионирование сценариев.

### Неделя 4 — Voice pipeline + Телефония
- Интеграция **Vapi/Retell**: создание assistant, привязка номера.
- Покупка/подключение номеров +998 (локальный SIP-провайдер).
- Входящие/исходящие звонки.
- **Узбекский голос**: выбор/дообученная TTS-модель, STT под узб. речь.
- Запись звонка + транскрипция + LLM-саммари.
- Webhooks: события звонка → БД + аналитика.

### Неделя 5 — Интеграции + Аналитика + Безопасность + Релиз
- Интеграции: **Telegram-бот**, amoCRM, Битрикс24 (webhooks/API).
- Дашборд: история звонков, конверсия, sentiment, средняя длительность, загрузка.
- **Безопасность**: RLS, rate limiting, аудит-логи, шифрование записей, 2FA, CSP/HSTS.
- **ЗРУ-547 aware**: документ о локализации ПДн, опция UZ-хостинга.
- QA: e2e (Playwright), перф (Lighthouse > 90), i18n-тесты.
- Продакшен-деплой, домен, SSL, мониторинг.
- Демо-видео, документация, онбординг.

---

## 3. Функциональное превосходство над zowy (чек-лист)

- [x] SSR/SSG → быстрее, SEO лучше
- [x] Нативный uz/ru/en i18n
- [x] Click/Payme/Uzcard/Humo платежи
- [x] Узбекский голос (STT/TTS)
- [x] Telegram-бот + интеграции
- [x] Визуальный IVR конструктор
- [x] Playground для теста агента
- [x] Реалтайм-аналитика + sentiment
- [x] Multi-tenant + роли
- [x] Соответствие ЗРУ-547 (опция UZ-хостинг)
- [x] Автообзвон (массовый прозвон базы)
- [x] Запись + транскрипт + саммари
- [x] White-label для реселлеров (post-MVP)
- [x] Моб. приложение для агентов (post-MVP)

---

## 4. Честные ограничения (что не влезет в 5 недель)

⚠️ **5 недель = MVP, готов к первым клиентам, НО не full parity со всеми фичами zowy.**
- Свой SIP-bridge (вместо Vapi/Retell) → ещё +4–6 недель. Берём готовый engine.
- Полный набор CRM (1С, HubSpot) → post-MVP.
- Mobile app → post-MVP.
- ЗРУ-547 полный compliance (UZ-сервер, сертификация) → post-MVP, консультация с юристом.
- Кастомная дообученная узб. TTS-модель → +2–3 недели; MVP = готовые модели.

**"100% лучше за месяц"** = реально по UX/скорости/i18n/локализации. По глубине фич — MVP, который масштабируем дальше.

---

## 5. Что нужно от тебя (blocking) для старта

1. **Скрины/видео кабинета zowy** после входа — чтобы клон был точным (иначе по аналогии).
2. **Voice engine**: Vapi/Retell (быстро, $) или свой pipeline (долго)? Рекомендую Vapi/Retell для MVP.
3. **Телефония**: есть доступ к узб. SIP / номерам +998? Кто провайдер?
4. **Платежи**: есть ли merchant-аккаунты Click/Payme? (нужны для биллинга).
5. **Команда**: один я / 2–3 человека? (влияет на сроки).
6. **Хостинг**: Vercel (быстро) или UZ-сервер сразу (ЗРУ-547)?
7. **Узбекский голос**: купить готовую модель / дообучить / достаточно качественного RU+UZ гибрида?
8. **Бренд**: имя, домен, логотип, цвета?

---

## 6. Структура проекта (после старта)

```
davr-voice/                   # Bun workspaces monorepo
├── apps/
│   ├── api/                  # Elysia backend (Bun)
│   │   └── src/
│   │       ├── routes/       # auth, billing, agents, ivr, calls, webhooks
│   │       ├── plugins/      # Elysia: auth, rate-limit, cors, i18n
│   │       ├── services/     # vapi/retell, click, payme, crm, stt/tts
│   │       └── index.ts      # app entry (app.listen)
│   ├── dashboard/            # Vite + React (кабинет, за auth)
│   │   └── src/
│   │       ├── pages/        # dashboard, agents, ivr-builder, calls, billing
│   │       ├── components/   # ui (shadcn) + ivr-builder (React Flow)
│   │       └── lib/eden.ts   # Eden Treaty клиент (типобезопасный API)
│   └── landing/              # Astro SSG (маркетинг + SEO)
├── packages/
│   ├── db/                   # Drizzle schema + миграции (Postgres)
│   └── shared/               # общие типы api↔front
├── i18n/                     # uz.json, ru.json, en.json
├── public/
└── docs/
```

---

## 7. Риски и митигация

| Риск | Митигация |
|------|-----------|
| Не уложиться в 5 недель | Жёсткий scope MVP, готовый voice engine (Vapi/Retell) |
| Узб. голос низкого качества | MVP — лучшие готовые модели; дообучать post-MVP |
| Платежи Click/Payme долго подключать | Начать процесс merchant-аккаунтов на неделе 1 |
| ЗРУ-547 compliance | Юрист-консультация параллельно; MVP на Vercel, миграция UZ post-MVP |
| Телефония UZ | Подключить SIP-провайдера сразу, неделя 1 |

---

## 8. Метрики успеха (после релиза)

- Lighthouse: Performance > 90, SEO = 100.
- LCP < 1.5с, FID < 100мс.
- Рабочий звонок end-to-end (узб./рус./англ.).
- ≥ 1 платящий пилотный клиент за месяц.
- Покрытие тестами критических путей (auth, биллинг, звонок).
