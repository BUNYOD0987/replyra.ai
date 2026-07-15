# Replyra.AI — Статус проекта и план продолжения

> **Последнее обновление:** 2026-07-04
> **Источник плана:** `PLAN_V2.md` (Dave93)
> **Точка продолжения:** Фаза 3 — `packages/ai` + чат-стриминг

---

## ✅ Что сделано (Фазы 0 → 2 + долги)

| Фаза | Статус | Коммит |
|---|---|---|
| Ф0 — Монорепо (Turborepo + Bun) | ✅ Готово | `0416d02` |
| Ф1 — `packages/db` (Drizzle, 18 таблиц, pgvector) | ✅ Готово, БД мигрирована | `ab625fb` |
| Ф2 — `apps/api` (Elysia + better-auth + Eden) | ✅ Готово, 11 тестов зелёные | `33356be` |
| Долги: Biome lint (§0.4), журнал §8, порт 3002 | ✅ Закрыты | `ec83c47` |

**Все проверки зелёные:**
- `bun run lint` → 0 ошибок (112 файлов)
- `turbo check-types` → 3/3 пакета
- `turbo build` → успешно
- `bun test` (apps/api) → 11 pass / 0 fail

---

## 🏗️ Текущая архитектура

```
replyra/                                  # монорепо (Turborepo + Bun 1.3.14)
├── apps/
│   ├── web/     @replyra/web   → Next.js 15 (:3000), Eden Treaty клиент
│   └── api/     @replyra/api   → Elysia на Bun (:3002), better-auth, модули
├── packages/
│   ├── db/      @replyra/db    → Drizzle (18 таблиц), postgres-js
│   └── config/  @replyra/config → tsconfig.base.json
├── turbo.json, biome.json, package.json (workspaces + catalog)
└── PLAN_V2.md, docs/plans/            # планы и журнал отклонений §8
```

**Поток данных:** Браузер → Next.js → Eden Treaty → Elysia API (:3002) → @replyra/db → Supabase

---

## ⚠️ ВАЖНО перед началом Фазы 3

1. **Порт API — 3002** (не 3001, тот занят другим проектом). Прописан во всех `.env`.
2. **`OPENAI_API_KEY` пустой** в `.env` — нужен для Фазы 3 (чат-стриминг). Добавь ключ:
   - локально: `apps/api/.env` и `apps/web/.env`
   - для деплоя: Vercel env vars
3. **Vercel деплой сломан** — нужно обновить Root Directory → `apps/web` в настройках Vercel project.
4. **Все .env — gitignored**, не утекут. Но в локальных копиях (`.env`, `apps/api/.env`, `apps/web/.env`) одинаковые значения.

---

## ⏭️ Фаза 3 — план продолжения (PLAN_V2 §3)

**Цель:** AI-агенты отвечают в Playground со стримингом через Elysia.

### Задачи (по PLAN_V2 §3.1–3.6)

1. **`packages/ai`** — новый пакет: AI SDK v7 (`ai@7.0.15`)
   - `src/agents.ts`: `buildAgent(cfg)` → `ToolLoopAgent` (инструкции + tools + stopWhen)
   - `src/tools/`: `searchKnowledge` (заглушка до Фазы 6)
   - `src/models.ts`: модели через AI Gateway строки (`anthropic/claude-sonnet-5`, `openai/...`)
   - deps: `ai` (catalog), `zod` (catalog)

2. **Chat-модуль в API** (`apps/api/src/modules/chat/index.ts`):
   - `POST /chat` → `createAgentUIStreamResponse({ agent, uiMessages, abortSignal, onFinish })`
   - загрузка конфига агента из БД + проверка workspace
   - `{ auth: true }` guard

3. **Web Playground** (`apps/web/src/components/app/Playground.tsx`):
   - сейчас заглушка (Phase 2 placeholder)
   - заменить на `useChat` (`@ai-sdk/react@^4`) + `DefaultChatTransport`
   - `api: ${API_URL}/chat`, `credentials: "include"`, `body: { agentId }`
   - рендер `message.parts` (text, tool-call)

4. **Персист диалогов**: `conversations` + `messages` (parts_json), учёт токенов в `usage_events`

5. **Env**: `AI_GATEWAY_API_KEY` (или `OPENAI_API_KEY`); fallback-модель в `packages/ai/src/models.ts`

### Критерии приёмки (§3)
- [ ] Playground стримит ответы реальной модели
- [ ] Диалог и usage пишутся в БД
- [ ] Отмена запроса (stop) работает
- [ ] Workspace-изоляция агентов покрыта тестом

### Протокол (§7.2) — НЕ пропускать
1. Перед Фазой 3 создать `docs/plans/2026-XX-XX-phase-3.md` (развёрнутый план)
2. Прочитать §8 журнала отклонений в `PLAN_V2.md`
3. Исполнять по шагам, коммит на задачу
4. Гейт приёмки: каждый критерий проверен исполнением (не «по коду»)

---

## 📝 Команды для продолжения

```bash
# 1. Проверить состояние
cd C:/Users/bunyod/Desktop/bunyod/better_than_zowy_ai/better\ than\ zowy.ai
git log --oneline -5                              # последние коммиты
bun run lint && bunx turbo check-types            # всё зелёное?

# 2. Запустить dev (оба сервера)
bunx turbo dev                                    # API :3002 + web :3000

# 3. Тесты
cd apps/api && bun test                           # 11 тестов

# 4. Перед Фазой 3 — добавить OPENAI_API_KEY в apps/api/.env и apps/web/.env
```

---

## 🔗 Полезные ссылки

- `PLAN_V2.md` — мастер-план Dave93 (все 8 фаз)
- `PLAN_V2.md` §8 — журнал отклонений (читать перед продолжением)
- `docs/plans/2026-07-04-phase-2.md` — детальный план Фазы 2
- GitHub: https://github.com/BUNYOD0987/better-than-zowy-ai
