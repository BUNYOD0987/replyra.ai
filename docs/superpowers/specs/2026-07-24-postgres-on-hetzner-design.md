# Дизайн: co-location Postgres на Hetzner + фикс web→API hairpin

Дата: 2026-07-24. Статус: одобрено, в реализации.

## Проблема

Вход и навигация по приложению тормозят. Замеры с живого прода (Asia-клиент):

| Сценарий | TTFB |
|---|---|
| Один серверный вызов `/api/auth/get-session`: прямо в VPS vs через `/backend`-прокси | **0.34s vs 1.53s** |
| `/app/dashboard` с валидной-по-виду cookie (layout делает getUser+getPlatformRole, затем redirect) — тёплый / холодный | **0.80s / 3.4s** |
| Тот же путь без cookie (редирект на edge, серверных вызовов нет) | 0.36s |

Две независимые причины «туда-сюда»:

1. **web→API hairpin.** Серверные компоненты (RSC в Vercel-функции, `fra1`) ходили на
   API через публичный `NEXT_PUBLIC_API_URL = <origin>/backend`, т.е. обратно на
   Vercel-edge → прокси → VPS, с холодным TLS. ~1.5s на вызов, ×2–3 на навигацию.
2. **API→БД кросс-регион.** API на Hetzner (Helsinki), Postgres на Neon (AWS
   eu-central-1, Frankfurt) → каждый запрос идёт по сети Helsinki↔Frankfurt
   (~25–30ms × число запросов на страницу).

## Решения (2 независимых)

### A. web→API напрямую (уже реализовано, деплой на Vercel)

`apps/web/src/lib/server-origin.ts` (новый): серверный origin выводится из
структуры прокси — если `NEXT_PUBLIC_API_URL` заканчивается на `/backend`, серверный
код бьёт прямо в цель rewrite (`62-238-56-253.sslip.io`), т.е. `fra1 → Helsinki`
напрямую (~30ms). Переопределяется `API_ORIGIN`/`BACKEND_ORIGIN`. Браузер остаётся
на `/backend` (куки first-party). Правки: `auth-server.ts`, `api-server.ts`.
Клиентские компоненты не тронуты. `check-types` = 0.

Деплой независим от Hetzner (это Vercel). После деплоя серверные auth-вызовы должны
упасть с ~0.44s (тёплый) до ~0.05s.

### B. Postgres на Hetzner (эта миграция)

Postgres переезжает в тот же `docker compose` рядом с API → запрос API→БД
становится localhost (sub-ms). Web остаётся на Vercel (перенос web дал бы только
~25ms `fra1→Helsinki` ценой потери edge/DX — не окупается).

**Данные:** чистая база, миграции заново (в Neon только тестовые данные). Без
pg_dump/restore.

#### Изменения

- **`deploy/docker-compose.prod.yml`**: сервис `postgres` (`pgvector/pgvector:pg17`,
  том `pg-data`, healthcheck `pg_isready`, наружу не торчит); `api`/`worker` получают
  `depends_on: postgres → service_healthy`; сервис `db-backup`
  (`prodrigestivill/postgres-backup-local:17-alpine`) с ночным `pg_dump` в
  `/opt/replyra/backups`, ретенция 7 дней / 4 недели / 6 месяцев.
- **`.env.deploy`** (гитигнорен → едет как `.env.prod`): `DATABASE_URL`/`DIRECT_URL`
  переведены на `postgresql://replyra:<pwd>@postgres:5432/replyra` (без `sslmode`);
  добавлен `POSTGRES_PASSWORD` (то же значение, что в URL). **Код БД не трогаем** —
  `postgres-js` берёт SSL-режим из строки; без `sslmode` TLS выключен.
- **`deploy/deploy.sh`**: все вызовы compose получают `--env-file .env.prod` (для
  подстановки `${POSTGRES_PASSWORD}`); шаг миграции теряет `--no-deps`, поэтому
  `run api ... db:migrate` сам поднимает postgres, ждёт `healthy` и запускает
  миграции (`migrate.ts` уже создаёт `vector`+`pg_trgm`+схему); создаётся
  `/opt/replyra/backups`.

## Runbook катовера (даунтайм допустим — прод ещё не запущен)

1. **Web (Vercel):** смёржить ветку в `main` → авто-деплой прод. Замерить `после`.
2. **Hetzner:** `SSH_KEY=~/.ssh/replyra_hetzner deploy/deploy.sh root@<IP>`.
   Скрипт: rsync кода → `.env.deploy`→`.env.prod` → build → up postgres+redis
   (ждёт healthy) → `db:migrate` (создаёт схему+расширения на чистой БД) → up всех
   сервисов → smoke `/health`.
3. **Завести заново:** developer (`ADMIN_EMAILS=flex27853@gmail.com`) работает из env.
   Зарегистрировать владельца → грант support-admin через UI (`/app/developer`) →
   демо-KB через `scripts/seed-demo.ts` (нужен существующий user).
4. **Верификация:** `/health`; регистрация+вход; дашборд открывается; **KB-ingest
   (проверка pgvector: `CREATE EXTENSION vector` + hnsw-индекс работают)**; смоук
   ответа агента; проверить, что `db-backup` создал первый файл (или дождаться 03:00).
5. **Neon:** держать ~несколько дней как страховку → затем удалить проект Neon.

## Откат

- Web: откатить деплой Vercel (Instant Rollback) — фикс изолирован.
- Hetzner БД: вернуть в `.env.deploy` старый Neon `DATABASE_URL`/`DIRECT_URL`,
  убрать сервис `postgres` из compose (или просто не указывать local URL), передеплоить.
  Neon-база не тронута до явного удаления.

## Риски / заметки

- **Тег `17-alpine`** бэкап-образа: `pg_dump` должен быть ≥ версии сервера (pg17).
  Если тег недоступен — запасной вариант: host-cron
  `docker compose exec -T postgres pg_dump ...` (гарантированно pg17-инструмент).
- **Один сервер = точка отказа** (осознанный размен ради простоты и цены). Митигация:
  ночные бэкапы + том `pg-data` переживает рестарт.
- **Бэкапы теперь наши** (Neon управлял сам). Оффсайт-копия (Hetzner Storage Box / S3)
  — P2.
- Публичные URL (`API_PUBLIC_URL`, Telegram webhook, widget embed) не меняются —
  это web-origin, не БД.

## Вне scope

- Перенос web с Vercel на Hetzner (обсуждено, отклонено — размен не окупается).
- Сброс пароля / верификация email / `?next=`-deep-link / ссылка на админ-консоль
  для developer (находки аудита авторизации — отдельными задачами).
- dev-`docker-compose.yml` не трогаем (у dev своя БД).

## Последний рычаг: домен `replyra.ai` (turnkey)

**Замер после деплоя (2026-07-24, авторизованный аккаунт):** один и тот же
эндпоинт `/metrics/overview` — **напрямую в локальную БД 0.23s vs через
Vercel-прокси ~1.3–1.6s (скачет)**. Полный дашборд-SSR ~0.8s TTFB. Sign-in POST
(клиентский путь) **~1.7s** — это остаток «вход тормозит». Вывод: серверная
часть и БД уже быстрые; ~1.5с на каждом **браузерном** вызове (в т.ч. sign-in) —
это Vercel-прокси `hkg1→Helsinki` с холодным TLS. Кодом не лечится — нужен домен
для first-party cookie напрямую к API.

**Код уже готов** (проверено): `apps/api/src/lib/auth.ts` полностью поддерживает
`COOKIE_DOMAIN` (crossSubDomainCookies, SameSite=Lax+Secure; без него прод падает
громко) и `trustedOrigins` уже содержит `replyra.ai`; `apps/web/next.config.ts`
теперь **сам отключает** `/backend`-rewrite, когда `NEXT_PUBLIC_API_URL` не
заканчивается на `/backend`. Значит переход = env + DNS + Caddy, без кода.

**Runbook (после покупки `replyra.ai`):**
1. **DNS:** `replyra.ai`+`www` → Vercel (по инструкции Vercel Domains);
   `api.replyra.ai` → A-запись на VPS `62.238.56.253`.
2. **Vercel:** добавить домен `replyra.ai`(+www) в проект; env
   `NEXT_PUBLIC_API_URL=https://api.replyra.ai` (Production) → redeploy (rewrite
   отключится сам через gate).
3. **`.env.deploy`** (→ `.env.prod`): `API_URL=https://api.replyra.ai`,
   `WEB_URL=https://replyra.ai`, `API_PUBLIC_URL=https://api.replyra.ai`,
   `COOKIE_DOMAIN=.replyra.ai`.
4. **`deploy/Caddyfile`:** сменить блок `62-238-56-253.sslip.io` →
   `api.replyra.ai` (Caddy сам возьмёт TLS, как только DNS указывает на VPS).
   `deploy/deploy.sh root@62.238.56.253`.
5. **Вебхуки:** перерегистрировать Telegram `setWebhook` на
   `https://api.replyra.ai/telegram/webhook/{id}`; widget embed берёт новый
   `API_PUBLIC_URL` сам.
6. **Проверка:** вход на `replyra.ai` (cookie first-party, работает Safari/iOS);
   замер sign-in (ожидание ~0.3–0.5s вместо 1.7s).

**Откат:** вернуть env на `/backend`-прокси + sslip-блок Caddy, redeploy.
