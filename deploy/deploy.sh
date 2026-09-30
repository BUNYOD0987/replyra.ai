#!/usr/bin/env bash
# Деплой на Hetzner одной командой: ./deploy/deploy.sh root@IP
#
# Первый запуск сам ставит Docker и создаёт /opt/replyra. Дальше каждый вызов —
# rsync кода + пересборка изменившихся слоёв + перезапуск изменившихся
# сервисов. Секреты едут отдельным явным шагом из .env.deploy (гитигнорен).
set -euo pipefail

# Всегда работаем из корня репо: rsync ниже льёт `./` с --delete, и запуск
# из deploy/ иначе заменил бы весь код на сервере содержимым deploy/.
cd "$(dirname "$0")/.."

SERVER="${1:?usage: deploy/deploy.sh root@SERVER_IP}"
DIR=/opt/replyra
SSH_KEY="${SSH_KEY:-$HOME/.ssh/replyra_hetzner}"
SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new "$SERVER")

# 0. Преflight: модели тарифов должны существовать на AI Gateway. Тариф pro
# однажды уехал в прод с id, на который шлюз отвечает 404 — каналы молча
# падали на fallback (клиент платил за Gemini, получал gpt-4o-mini), а
# /chat и виджет просто ошибались. Ключ берём из .env.deploy — того же
# файла, который поедет на сервер. Без ключа скрипт предупредит и пропустит.
# sed снимает обрамляющие кавычки: в env-файле «KEY="vck_…"» — нормальная
# запись, но в заголовке Authorization кавычки дают 401, и проверка обвиняла
# исправные модели вместо ключа (напоролись на первом же реальном запуске).
if [ -f .env.deploy ]; then
  AI_GATEWAY_API_KEY="$(grep -E '^AI_GATEWAY_API_KEY=' .env.deploy | cut -d= -f2- \
    | sed -E 's/^[[:space:]]*["'"'"']?//; s/["'"'"']?[[:space:]]*$//' || true)" \
    bun run scripts/check-plan-models.ts
fi

# 1. Docker на сервере (идемпотентно). backups/ — том для ночных pg_dump'ов.
"${SSH[@]}" 'command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh'
"${SSH[@]}" "mkdir -p $DIR $DIR/backups"

# 2. Код. Исключаем всё локальное и ЛЮБЫЕ env-файлы — секреты едут шагом 3.
#
# backups — ОБЯЗАТЕЛЬНОЕ исключение. Шаг 1 создаёт этот каталог, но в репозитории
# его нет, и --delete сносил его на КАЖДОМ деплое. Контейнер ночных дампов
# оставался с пустым монтированием и падал каждую ночь с «can't create directory
# /backups/last/»: за всё время не появилось ни одного файла. После ухода с Neon
# это единственная копия всех данных клиентов — потеря тома означала бы потерю
# аккаунтов, переписок, баз знаний и подписок без возможности восстановления.
#
# --filter ':- .gitignore' — на сервер едет только то, что и так лежит в
# репозитории. Без этого правила rsync тащил ВСЁ локальное содержимое рабочей
# копии: в корне припаркован посторонний проект myApp/ на 90 МБ, и он ездил на
# боевую машину при каждом деплое — чужой исходник со своими ключами на
# сервере с базой клиентов, плюс лишние минуты на каждую выкладку.
rsync -az --delete \
  -e "ssh -i $SSH_KEY -o StrictHostKeyChecking=accept-new" \
  --filter=':- .gitignore' \
  --exclude .git --exclude node_modules --exclude .next --exclude .turbo \
  --exclude '.env*' --exclude '*.log' --exclude backups \
  ./ "$SERVER:$DIR/"

# Подстраховка: каталог должен существовать и после rsync, иначе Docker
# смонтирует пустоту, а ошибку мы увидим только через сутки.
"${SSH[@]}" "mkdir -p $DIR/backups"

# 3. Секреты: локальный .env.deploy → серверный .env.prod.
if [ -f .env.deploy ]; then
  scp -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new .env.deploy "$SERVER:$DIR/.env.prod"
else
  "${SSH[@]}" "test -f $DIR/.env.prod" \
    || { echo "нет ни локального .env.deploy, ни $DIR/.env.prod на сервере" >&2; exit 1; }
fi

# `--env-file .env.prod` нужен для подстановки ${POSTGRES_PASSWORD} в compose
# (интерполяция читает .env из CWD, а секреты лежат в .env.prod).
COMPOSE="docker compose --env-file .env.prod -f deploy/docker-compose.prod.yml"

# 4. Сборка, миграции, запуск — именно в этом порядке. Миграции гоняются из
# свежесобранного образа ДО подъёма сервисов (эквивалент preDeployCommand
# в render.yaml): без этого новая таблица (как amocrm_connections в 0015)
# не появится, и первый же inbound-джоб упадёт на «relation does not exist».
# Без --no-deps: `run api` сам поднимет postgres (и redis) и дождётся их
# healthcheck перед миграцией — migrate.ts создаст vector+pg_trgm+схему.
"${SSH[@]}" "cd $DIR && $COMPOSE build"
# Дамп ДО миграций. Ночной бэкап может быть почти суточной давности, а
# миграция с переносом данных (как 0027: роли по email → по user_id) без
# свежей копии откатывается только с потерей всего, что пришло за день.
# Пустой или битый дамп останавливает релиз до миграции. Храним пять
# последних — ротация db-backup эти файлы не трогает.
"${SSH[@]}" "set -euo pipefail; cd $DIR && $COMPOSE up -d postgres >/dev/null \
  && F=backups/pre-deploy-\$(date -u +%Y%m%d-%H%M%S).sql.gz \
  && $COMPOSE exec -T postgres pg_dump -U replyra -d replyra | gzip > \$F \
  && gzip -t \$F && [ \$(stat -c %s \$F) -gt 1024 ] \
  && echo \"pre-deploy dump: \$F (\$(stat -c %s \$F) bytes)\" \
  && ls -1t backups/pre-deploy-*.sql.gz | tail -n +6 | xargs -r rm --"
"${SSH[@]}" "cd $DIR && $COMPOSE run --rm api sh -c 'cd /app && bun run db:migrate'"
"${SSH[@]}" "cd $DIR && $COMPOSE up -d --remove-orphans"

# 5. Смоук: health API изнутри сети compose (снаружи он закрыт — и это правильно).
sleep 5
"${SSH[@]}" "cd $DIR && $COMPOSE exec -T api \
  bun -e \"fetch('http://localhost:3002/health').then(r=>r.text()).then(t=>{console.log('health:',t)})\""
echo "OK: деплой прошёл. Снаружи: https://api.replyra.flexart.app/health"
