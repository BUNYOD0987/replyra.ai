# REPLYRA — План работы (roadmap)

> Последнее обновление: 2026-07-03
> Текущий статус: MVP задеплоен, публичный, БД в Supabase.

---

## ✅ Что уже сделано

- [x] **Фаза 1 — Лендинг.** Премиум-сайт, 3 языка (uz/ru/en), hero с живым демо, Bento-модули, Prompt Studio showcase, тарифы, отзывы, SEO.
- [x] **Фаза 2 — Auth + каркас кабинета.** Реальная регистрация/вход (bcrypt, сессии, cookies), 11 страниц модулей, сайдбар, защита маршрутов.
- [x] **Фаза 3 — Рабочие модули.** Agents CRUD (создание/редактирование/удаление/статус), Workflow Builder (React Flow + autosave), Playground (чат с агентом, mock fallback).
- [x] **Деплой.** Сайт публичный: https://replyra-kappa.vercel.app
- [x] **БД в облаке.** Supabase (PostgreSQL, Singapore), 7 таблиц.
- [x] **Бренд.** Davra → **Replyra.AI** (логотип-линза, переводы, meta).

---

## 🔴 РЕШЕНО: НЕ делать userbot (AI управляет личным акком)

**Причина:** бан аккаунта пользователя за 1-7 дней + незаконно (ЗРУ-547) + технически ломается. Это убьёт продукт.

**Вместо этого — официальный путь** (как у zowy.ai, Chatbase, Botpress):
клиенты пишут официальному боту / Business API → AI-агент отвечает от имени бизнеса.

---

## 📅 ЗАВТРА — приоритеты (по порядку)

### Шаг 1. AI-ключ (БЛОКЕР всего умного)
Без него Playground, бот и Knowledge Base — demo-заглушки.

- [ ] Выбрать провайдера:
  - [ ] Google Gemini — **бесплатно** (15 req/мин), рекомендуется для старта
  - [ ] OpenAI (GPT-4o-mini) — ~$5/1М токенов, быстрее/умнее
  - [ ] Claude — есть бесплатный tier
- [ ] Получить ключ
- [ ] Вставить в `.env` → `OPENAI_API_KEY` (или `GOOGLE_GENERATIVE_AI_API_KEY`)
- [ ] Вставить в Vercel env vars + передеплоить
- [ ] Проверить: Playground отвечает реальным AI

**Результат:** AI-агенты Replyra.AI реально умные.

---

### Шаг 2. Telegram-бот (официальный, как у zowy)
- [ ] Создать бота через @BotFather (`/newbot`) → получить токен
- [ ] В Replyra.AI: новая страница `/app/integrations/telegram` (форма ввода токена)
- [ ] Бэкенд: webhook endpoint `/api/telegram/webhook` (приём сообщений от Telegram)
- [ ] Привязка: какой AI-агент отвечает на каком боте
- [ ] Приём сообщения → вызов AI-агента → ответ в Telegram
- [ ] Сохранение диалога в `chat_messages` (видно в кабинете)
- [ ] Webhook URL: `https://replyra-kappa.vercel.app/api/telegram/webhook`
- [ ] Установить webhook: `setWebhook` через Telegram API

**Результат:** клиент пишет боту в Telegram → получает ответ от AI-агента Replyra.AI.

---

### Шаг 3. Knowledge Base (RAG) — реальная
- [ ] Заменить mock на реальную загрузку файлов (PDF/DOCX/TXT)
- [ ] Chunking документов
- [ ] Embeddings (через AI-ключ из Шага 1)
- [ ] Векторное хранилище (pgvector в Supabase — бесплатно, уже есть)
- [ ] Поиск по базе при ответе агента
- [ ] Playground/Telegram используют Knowledge Base

**Результат:** агент отвечает по документам пользователя (прайс, FAQ).

---

## 📆 ПОЗЖЕ (не завтра)

### Фаза 4 — Интеграции + Billing + CRM (реальные)
- [ ] WhatsApp Business Cloud API (нужна верификация Meta)
- [ ] Instagram Business API
- [ ] Веб-виджет (embed на сайт)
- [ ] Click / Payme платежи (нужны merchant-аккаунты)
- [ ] CRM — реальные лиды/сделки в БД
- [ ] Analytics — реальные метрики из диалогов

### Дополнительно
- [ ] Кастомный домен `replyra.ai` (купить + настроить DNS в Vercel)
- [ ] Восстановление пароля / email-верификация
- [ ] 2FA
- [ ] Приглашения в workspace по email
- [ ] White-label для реселлеров

---

## 🔑 Доступы (хранить надёжно)

```
Сайт:        https://replyra-kappa.vercel.app
GitHub:      BUNYOD0987/better-than-zowy-ai
Vercel:      аккаунт flex27853-3462
Supabase:    проект supa (project ref: dakvsgsewliwnmcpigcn)
Supabase пароль: [хранится у владельца]
Тест-аккаунт Replyra.AI: davron@replyra.ai / replyra2026
```

---

## Завтра начинаем с Шага 1 (AI-ключ).

Без него всё остальное — полумеры.
