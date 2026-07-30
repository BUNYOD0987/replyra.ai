# 🛣️ Replyra.AI — Дорожная карта

> **Цель:** стать лучшей AI-платформой обслуживания клиентов в Узбекистане, превосходящей zowy.ai

**Последнее обновление:** 2026-07-14
**Дедлайн демо:** четверг, 2026-07-17

> ⚠️ Документ исторический: планы и чек-листы ниже писались до запуска инфраструктуры.
> **Актуальное состояние проекта — в [STATUS.md](STATUS.md)**, свежие планы — в `docs/plans/`.

---

## ✅ ЧТО УЖЕ СДЕЛАНО (бэкенд — продакшн уровня)

| Модуль | Статус | Детали |
|--------|--------|--------|
| Auth | ✅ Готово | better-auth, rate limit, кросс-домен |
| Telegram | ✅ Готово | grammy, webhook, очереди, идемпотентность |
| WhatsApp | ✅ Готово | Meta Cloud API, OAuth, HMAC verify |
| Instagram | ✅ Готово | Meta Graph API, OAuth, webhook |
| Bitrix24 CRM | ✅ Готово | webhook, автосоздание лидов, Kanban |
| RAG / Knowledge | ✅ Готово | pgvector, гибридный поиск, keyword fallback |
| Billing | ✅ Готово | Click + Payme, квоты, checkout sessions |
| Web чат виджет | ✅ Готово | AI SDK v7 streaming |
| Voice AI (код) | ✅ Готово | Vapi service в режиме заглушки |
| Dashboard | ✅ Готово | реальные метрики из БД |
| Workflow builder | ✅ Готово | ReactFlow canvas, 10 типов нод |
| Лендинг | ✅ Готово | 13 секций, 3 языка, премиум UI |
| i18n | ✅ Готово | UZ / RU / EN, 0 пропусков |
| Деплой | ✅ Работает | Vercel (web) + Hetzner: API, воркер, Postgres, Redis, Caddy в docker-compose |

---

## 🔥 ФАЗА 1 — Демо боссу (к четвергу 17.07)

**Бюджет:** $17 (~180k сум)
**Цель:** показать рабочий продукт

### 1.1 Voice AI — активировать ⏳
- [ ] Получить `VAPI_API_KEY` (пользователь регистрируется)
- [ ] Получить `NEXT_PUBLIC_VAPI_PUBLIC_KEY`
- [ ] Вставить ключи в Render env vars + Vercel env vars
- [ ] Создать Vapi Assistant (Support тип, Gemini 2.5 Flash, Deepgram, 11Labs)
- [ ] Протестировать web call на сайте
- **Код:** полностью готов, только ключи

### 1.2 Analytics — реальные данные ❌
- [ ] Заменить `BARS` mock на `api.metrics.conversationsTrend`
- [ ] Заменить `CHANNEL_DATA` mock на `api.metrics.channelBreakdown`
- [ ] Убрать `<DemoBadge />`
- [ ] Добавить выбор периода (7д / 30д / 90д)
- **Файлы:** `apps/web/src/app/[locale]/(app)/app/analytics/page.tsx`
- **API:** `apps/api/src/modules/metrics/index.ts` (уже есть данные)

### 1.3 Conversations — реальные диалоги ❌
- [ ] Заменить `CONVOS` mock на `api.conversations.list`
- [ ] Фильтры: по каналу, по агенту, по статусу
- [ ] Клик на диалог → открытие переписки
- [ ] Убрать `<DemoBadge />`
- **Файлы:** `apps/web/src/app/[locale]/(app)/app/conversations/page.tsx`
- **API:** нужен `GET /conversations` с пагинацией

### 1.4 Render — не лагает ⏳
- [ ] Купить Render Starter $7/мес ИЛИ
- [ ] Настроить cron-job.org пинг `/health` каждые 10 мин (бесплатно)

### 1.5 Финальная проверка перед демо ❌
- [ ] Создать тестового агента с реальным промптом
- [ ] Загрузить базу знаний (прайс, FAQ)
- [ ] Протестировать чат → AI отвечает по базе
- [ ] Протестировать голосовой звонок
- [ ] Проверить все 3 языка

---

## 🚀 ФАЗА 2 — Превосходство над zowy (неделя 2-3)

**Бюджет:** ~$50/мес
**Цель:** фичи, которых у zowy нет + догнать где отстаём

### 2.1 Workflow Runtime Engine ❌ КРИТИЧНО
> Главная фишка Business тарифа. Сейчас builder сохраняет граф, но НЕ исполняет.
- [ ] Создать `apps/queue/src/workers/workflow.worker.ts`
- [ ] Интерпретатор графа: обход от Start node по edges
- [ ] Node executors:
  - [ ] **AI node** → вызов LLM с config.prompt
  - [ ] **Message node** → отправка текста в канал
  - [ ] **Condition node** → ветвление по expression
  - [ ] **Delay node** → setTimeout / BullMQ delayed job
  - [ ] **Action/API node** → HTTP запрос по config.url
  - [ ] **Webhook node** → регистрация внешнего триггера
  - [ ] **Handoff node** → передача человеку
- [ ] Привязка workflow к каналу (входящее сообщение → workflow)
- [ ] Логирование выполнения шагов
- **Файлы:** `apps/queue/src/workers/`, `packages/shared/src/workflow-runtime.ts`

### 2.2 Демо-звонок на лендинге ❌
> Как у zowy: введи номер → AI звонит
- [ ] Форма на Hero: "Введите номер для демо-звонка"
- [ ] `POST /voice/demo-call` → Vapi outbound call
- [ ] Rate limit (1 звонок / IP / час)
- **Файлы:** `apps/web/src/components/sections/Hero.tsx`, `apps/api/src/modules/voice/index.ts`

### 2.3 Дополнительные CRM ❌
- [ ] **1С** интеграция (REST/HTTP)
- [ ] **Billz** интеграция (API)
- [ ] Экспорт лидов в CSV/Excel
- **Файлы:** `apps/api/src/modules/`, `apps/web/src/app/.../integrations/`

### 2.4 Аналитика отзывов ❌
- [ ] Sentiment analysis (positive/negative/neutral) на диалогах
- [ ] Дашборд удовлетворённости клиентов
- [ ] Алерты при негативных отзывах
- **Файлы:** `packages/ai/src/sentiment.ts`, `apps/api/src/modules/metrics/`

---

## 👑 ФАЗА 3 — Локальное превосходство (месяц 2)

**Бюджет:** ~$250/мес
**Цель:** доминировать на рынке UZ

### 3.1 Нативный узбекский голос ❌
> Zowy имеет 12 узбекских голосов. Это их главное преимущество.
- [ ] Интегрировать **Aisha AI** (Ташкент) для STT/TTS на узбекском
- [ ] Кастомный Vapi provider через `customVoiceEndpoint`
- [ ] Каталог голосов (мужские/женские, разные тембры)
- [ ] Переключатель языка в реальном времени
- **Файлы:** `apps/api/src/services/voice.ts`, `packages/ai/src/tts.ts`

### 3.2 SIP Trunk — звонки на реальные номера ❌
- [ ] Подключить **sipout.net** (покрытие UZ + RU)
- [ ] Купить виртуальный номер
- [ ] Inbound: клиент звонит на номер → AI отвечает
- [ ] Outbound: AI звонит клиенту (follow-up, напоминания)
- **Файлы:** `apps/api/src/services/voice.ts`, Vapi SIP config

### 3.3 Outbound кампании ❌
- [ ] Загрузка списка номеров (CSV)
- [ ] Массовый обзвон по расписанию
- [ ] Скрипты对话а (из workflow)
- [ ] Отчёт: дозвон / не дозвон / длительность / результат
- **Файлы:** `apps/api/src/modules/campaigns/`, `apps/web/src/app/.../campaigns/`

### 3.4 Mobile-first дашборд ❌
- [ ] Адаптировать dashboard под телефон
- [ ] PWA (установка на главный экран)
- [ ] Push-уведомления о новых диалогах
- **Файлы:** `apps/web/src/app/...`, `apps/web/public/manifest.json`

---

## 🏗️ ФАЗА 4 — Масштабирование (месяц 3+)

### 4.1 Мульти-арендность (Multi-tenant)
- [ ] Белый лейбл (white-label) для агентств
- [ ] Управление несколькими workspace
- [ ] Роли: Owner / Admin / Agent / Viewer

### 4.2 AI улучшения
- [ ] GPT-5 / Claude Opus как опция premium тарифа
- [ ] Автокатегоризация обращений
- [ ] Предсказание оттока клиентов (churn prediction)
- [ ] Автогенерация базы знаний из истории диалогов

### 4.3 Интеграции
- [ ] Facebook Messenger
- [ ] ВКонтакте (для RU рынка)
- [ ] Zapier / Make.com webhook
- [ ] Slack / Telegram уведомления для команды

### 4.4 Enterprise
- [ ] SSO (Google Workspace, Microsoft)
- [ ] SOC2 / аудит безопасности
- [ ] On-premise развёртывание
- [ ] SLA 99.9% uptime

---

## 💰 БЮДЖЕТ ПО ФАЗАМ

| Фаза | Когда | Бюджет | Результат |
|------|-------|--------|-----------|
| 1. Демо | 17 июля | **$17** | рабочий прототип для босса |
| 2. Превосходство | неделя 2-3 | **$50/мес** | фичи лучше zowy |
| 3. Локальный лидер | месяц 2 | **$250/мес** | узбекский голос + SIP |
| 4. Масштаб | месяц 3+ | **$500+/мес** | enterprise клиенты |

---

## 🎯 КЛЮЧЕВЫЕ ПРЕИМУЩЕСТВА над zowy.ai

| # | Фича | У zowy | У Replyra.AI |
|---|------|--------|---------|
| 1 | **WhatsApp** | ❌ нет | ✅ есть |
| 2 | **RAG / база знаний** | ❌ нет | ✅ есть |
| 3 | **Web чат виджет** | ❌ нет | ✅ есть |
| 4 | **Бесплатный тариф** | ❌ нет | ✅ есть |
| 5 | **Визуальный workflow** | только IVR | ✅ полный canvas |
| 6 | **Кросс-доменный деплой** | ? | ✅ Vercel+Render |

---

## 📋 ЧЕК-ЛИСТ КЛЮЧЕЙ (нужно от пользователя)

| Ключ | Где получить | Статус | Фаза |
|------|-------------|--------|------|
| `VAPI_API_KEY` | Vapi dashboard → API Keys | ⏳ ждём | 1 |
| `NEXT_PUBLIC_VAPI_PUBLIC_KEY` | Vapi → Client SDK Key | ⏳ ждём | 1 |
| Telegram bot token | @BotFather → /newbot | ⏳ нужен для live | 2 |
| Click merchant ID | click.uz → партнёрам | ⏳ нужен для реал платежей | 2 |
| Payme merchant ID | payme.uz → партнёрам | ⏳ нужен для реал платежей | 2 |
| Bitrix24 webhook | B24 → приложения → webhook | ⏳ нужен для live CRM | 2 |
| Aisha AI API | aisha.group | ⏳ нужен для узб голоса | 3 |
| sipout.net SIP | sipout.net | ⏳ нужен для реал звонков | 3 |
| Домен replyra.ai | registrar.uz | ⏳ желательно | 2 |

---

## 🏗️ ТЕХНИЧЕСКИЙ СТЕК

```
Frontend:  Next.js 16 + React 19 + Tailwind v4 + shadcn/ui
Backend:   Elysia + better-auth + Eden Treaty
AI:        Vercel AI Gateway (Gemini 3.x по тарифу) + AI SDK v7
Voice:     Vapi.ai (+ Aisha AI для узбекского)
БД:        PostgreSQL 17 + pgvector + Drizzle ORM (свой контейнер рядом с API)
Очереди:   BullMQ + Redis (свой контейнер, AOF)
Хостинг:   Vercel (web) + Hetzner (API, воркер, БД, Redis)
Языки:     Uzbek / Russian / English
```

---

## 📊 МЕТРИКИ УСПЕХА

### К четвергу 17.07:
- [ ] Сайт открывается без лагов (< 3 сек)
- [ ] Чат отвечает на вопросы по базе знаний
- [ ] Голосовой звонок работает
- [ ] Дашборд показывает реальные цифры

### Через 1 месяц:
- [ ] 5+ платящих клиентов
- [ ] 1000+ обработанных сообщений
- [ ] 10+ голосовых звонков

### Через 3 месяца:
- [ ] 50+ клиентов
- [ ] Узбекский голос (как у zowy)
- [ ] Outbound кампании
- [ ] MRR $2000+
