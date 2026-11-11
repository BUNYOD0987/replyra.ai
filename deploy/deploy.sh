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

# Preflight конфига сервера: сети, пароль Redis, апстрим Caddy. Сервер общий с
# соседними проектами, и одна строка в compose может снова положить Redis и
# базу в их сеть — скрипт объясняет, что именно не так.
bun run scripts/check-deploy-config.ts

# 1. Docker на сервере (идемпотентно). backups/ — том для ночных pg_dump'ов.
"${SSH[@]}" 'command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh'
"${SSH[@]}" "mkdir -p $DIR $DIR/backups"

# Переменные, без которых compose не стартует вовсе (в файле они стоят как
# \${ИМЯ:?…}): пароль Redis, адреса для сборки сайта, секрет адреса посетителя.
# Проверяем ДО rsync: иначе на сервере уже лежал бы новый compose, а собрать
# его было бы нечем — полуобновлённое состояние.
for v in REDIS_PASSWORD API_URL WEB_URL WEB_FORWARD_SECRET; do
  if [ -f .env.deploy ]; then
    grep -qE "^$v=.+" .env.deploy
  else
    "${SSH[@]}" "grep -qE '^$v=.+' $DIR/.env.prod"
  fi || {
    echo "нет $v в .env.deploy (или в $DIR/.env.prod на сервере)." >&2
    echo "секреты генерируются так: openssl rand -hex 24 — допишите строкой $v=значение и повторите." >&2
    exit 1
  }
done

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
# replyra-web:good — последний образ сайта, прошедший смоук; им неудачный релиз
# и возвращают (команду печатает смоук ниже). Тег ставится ПОСЛЕ смоука, а не
# здесь: помеченный перед сборкой, он после сорванного прогона указывал бы на
# образ, который ни разу не работал. Эта строка — только для самого первого
# запуска, когда тега ещё нет, а работающий образ заведомо исправен. У API
# такого тега нет намеренно: после миграций прежний код может не сойтись с
# новой схемой, его чинят вперёд.
"${SSH[@]}" "docker image inspect replyra-web:good >/dev/null 2>&1 || docker tag replyra-web replyra-web:good 2>/dev/null || true"
# Сборка сайта упала, а правку API нужно выкатить срочно — обойти вручную:
#   $COMPOSE build api \
#     && $COMPOSE run --rm api sh -c 'cd /app && bun run db:migrate' \
#     && $COMPOSE up -d api worker
# Образ сайта при этом остаётся прежним и продолжает работать. Дамп перед
# миграцией обход не делает — если в правке есть миграция, сначала снять его
# командой ниже.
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
# --remove-orphans безопасен для соседей: их compose-проекты называются
# vendlingo и dino-survival, а не deploy, — чужие контейнеры он не видит.

sleep 5

# Caddy сам файл не перечитывает, а compose не пересоздаёт контейнер, если
# поменялось только содержимое Caddyfile. reload сначала проверяет конфиг и
# при ошибке оставляет прежний (деплой тогда падает здесь, громко), а при
# успехе меняет его без обрыва соединений. Пауза выше — чтобы только что
# пересозданный Caddy успел открыть свой admin-порт.
"${SSH[@]}" "cd $DIR && $COMPOSE exec -T caddy \
  caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile"

# 5. Смоук: health API изнутри сети compose (снаружи он закрыт — и это правильно)
# и тот же health глазами Caddy — по сети edge и имени replyra-api, как ходит
# живой трафик.
"${SSH[@]}" "cd $DIR && $COMPOSE exec -T api \
  bun -e \"fetch('http://localhost:3002/health').then(r=>r.text()).then(t=>{console.log('health:',t)})\""
"${SSH[@]}" "cd $DIR && $COMPOSE exec -T caddy wget -qO- http://replyra-api:3002/health" \
  | sed 's/^/caddy→api: /'
# Сайт: Next стартует на пару секунд дольше API, поэтому с повторами. Блог —
# не случайная страница: статьи читаются с диска образа, и если трассировка
# файлов Next их потеряет, сломается именно она. wget выходит с ошибкой на
# любой ответ кроме 2xx, так что «ok» — это настоящая страница, а не 500.
"${SSH[@]}" "cd $DIR && for i in 1 2 3 4 5 6 7 8 9 10; do \
  $COMPOSE exec -T caddy wget -q -O /dev/null http://replyra-web:3000/ru/blog && { echo 'caddy→web: /ru/blog ok'; exit 0; }; \
  sleep 3; done; exit 1" || {
  echo "caddy→web: сайт не отвечает. API и воркер уже новые, сайт — нет." >&2
  echo "Вернуть прежний сайт (на сервере):" >&2
  echo "  docker tag replyra-web:good replyra-web && cd $DIR && $COMPOSE up -d --no-build web" >&2
  exit 1
}
"${SSH[@]}" "docker tag replyra-web replyra-web:good"

# 6. Уборка. Кэш сборки BuildKit рос на 10–14 ГБ в месяц (29 ГБ к 30.09), а
# каждая сборка оставляет прежний образ replyra-app без тега. Кэш старше недели
# (по последнему использованию) и образы без тега не нужны ни одному
# контейнеру. Кэш общий на весь сервер — соседи просто соберутся чуть дольше.
# Сбой уборки не делает удачный деплой неудачным.
# Второй проход — по объёму: неделя плотных релизов сайта (каждая сборка Next
# — сотни мегабайт слоёв) успевала бы вырасти раньше, чем сработает возраст.
"${SSH[@]}" "docker builder prune -f --filter until=168h && docker builder prune -f --max-used-space 10GB && docker image prune -f" \
  | tail -n 2 || echo "предупреждение: уборка docker не прошла, деплой при этом цел" >&2
echo "OK: деплой прошёл. Снаружи: https://api.replyra.flexart.app/health"
