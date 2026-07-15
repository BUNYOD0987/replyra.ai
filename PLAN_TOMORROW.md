# План на завтра — Replyra.AI «лучше zowy.ai»

> Дата: 2026-07-10. Контекст сессии: локальная БД работает (243мс дашборд),
> Instagram + WhatsApp код готов, ждут App Review Meta.

## 📊 Текущий статус (что уже сделано)

| Функция | Статус |
|---|---|
| Web-чат + AI стриминг (Gemini) | ✅ работает |
| Knowledge Base (RAG, pgvector) | ✅ работает |
| Telegram | ✅ код готов (нужен токен @BotFather) |
| Instagram DM | ✅ код готов (нужен App Review Meta) |
| WhatsApp | ✅ код готов (нужен App Review Meta) |
| Биллинг Click/Payme | ✅ sandbox |
| Дашборд + метрики | ✅ 243мс (локальная БД) |
| Локальный Postgres 17 + pgvector | ✅ установлен |

## Что НЕ хватает, чтобы «всё как у zowy.ai + лучше»

1. **🔗 Битрикс24 CRM** — главная задача завтра
2. **📞 Голос/IVR/SIP** — финальная большая фаза
3. **🐛 Баги/полировка** — мелочи, найденные при тесте

---

## ЗАВТРА — План работ (по приоритету)

### Задача 1: 🔗 Битрикс24 CRM интеграция (основная)
**Зачем:** zowy.ai заявляет «интеграции с CRM». Битрикс24 — №1 в Узбекистане/СНГ.

**Что делаем:**
- [ ] Исследовать Битрикс24 REST API (входящий вебхук, исходящий REST)
- [ ] Схема БД: `bitrix24_connections` (portal_url, webhook_secret, access_token_encrypted, agent_id)
- [ ] Модуль `apps/api/src/modules/bitrix24/`:
  - webhook приёма новых лидов/сообщений из Битрикс24
  -双向 sync: AI-ответ → создаёт комментарий/сообщение в CRM
- [ ] Воркер `bitrix24-inbound` (как telegram/instagram)
- [ ] UI: `Bitrix24Connect.tsx` на странице интеграций

**Внешнее требование:** портал Битрикс24 (можно бесплатный) + исходящий вебхук.

### Задача 2: 📞 Голос/IVR/SIP — проектирование
**Зачем:** это ядро zowy.ai, самый сильный разрыв. Но самое сложное.

**Что делаем ЗАВТРА (только исследование + решение):**
- [ ] Сравнить варианты для рынка Узбекистана:
  - **Twilio + Deepgram + ElevenLabs** (облако) — быстро, но $ за рубеж
  - **Asterisk/FreeSWITCH + локальный** — дешевле, но сложно разворачивать
  - **Узбекские провайдеры** (Alovoice, Uzmobile SIP-trunk)
- [ ] Выбрать лучший вариант и написать детальный план (не код)

### Задача 3: 🐛 Полировка (мелочи из теста)
- [ ] Bull Board `/admin/queues` — спорадически падает на старте API (CJS/ESM конфликт @bull-board/elysia). Сделать стабильным.
- [ ] Главная страница `/uz` грузится 3с первый раз (Next dev компиляция) — это норм для dev, но проверить на проде.
- [ ] Закоммитить ветки `feat/instagram-channel` + создать PR в main.

### Задача 4: 🔑 Живой Telegram (если дашь токен)
- [ ] Токен от @BotFather → `connectBot`
- [ ] cloudflared туннель на порт 3002 → публичный HTTPS
- [ ] Регистрация webhook → реальный бот отвечает в Telegram

---

## 🚀 Как начать завтра (команды)

```bash
# 1. Убедиться что Postgres + Memurai службы запущены (Автоматический старт)
# 2. Поднять сервисы
cd "C:\Users\bunyod\Desktop\better than zowy.ai"
(cd apps/api && bun run src/index.ts > /tmp/api.log 2>&1 &)
(cd apps/queue && bun run dev > /tmp/queue.log 2>&1 &)
(cd apps/web && bun run dev > /tmp/web.log 2>&1 &)

# 3. Проверить
curl http://localhost:3002/health

# 4. Войти в браузере
# http://localhost:3000/uz/login
# 123@123.uz / 12345678
```

## Доступы и креды
- **Сайт:** http://localhost:3000/uz/login
- **Email:** `123@123.uz`  **Пароль:** `12345678`
- **Локальная БД:** `postgresql://postgres:postgres@localhost:5432/replyra`
- **Redis:** Memurai, localhost:6379
- **Supabase бэкап:** `.env.supabase.bak` (для прода)

## Ветку git
- Текущая: `feat/instagram-channel` (Instagram + WhatsApp + перф фиксы)
- Main: `main` (shadcn dashboard + фазы 0-7)
- Завтра: ветка `feat/bitrix24-crm`

## Чего НЕ делать завтра
- Не трогать код, пока не проверен сайт в браузере
- Не обещать голос «за день» — это неделями
- Не менять локальную БД обратно на Supabase (будет лагать)
