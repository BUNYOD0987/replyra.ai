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

# 1. Docker на сервере (идемпотентно).
"${SSH[@]}" 'command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh'
"${SSH[@]}" "mkdir -p $DIR"

# 2. Код. Исключаем всё локальное и ЛЮБЫЕ env-файлы — секреты едут шагом 3.
rsync -az --delete \
  -e "ssh -i $SSH_KEY -o StrictHostKeyChecking=accept-new" \
  --exclude .git --exclude node_modules --exclude .next --exclude .turbo \
  --exclude '.env*' --exclude '*.log' \
  ./ "$SERVER:$DIR/"

# 3. Секреты: локальный .env.deploy → серверный .env.prod.
if [ -f .env.deploy ]; then
  scp -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new .env.deploy "$SERVER:$DIR/.env.prod"
else
  "${SSH[@]}" "test -f $DIR/.env.prod" \
    || { echo "нет ни локального .env.deploy, ни $DIR/.env.prod на сервере" >&2; exit 1; }
fi

# 4. Сборка, миграции, запуск — именно в этом порядке. Миграции гоняются из
# свежесобранного образа ДО подъёма сервисов (эквивалент preDeployCommand
# в render.yaml): без этого новая таблица (как amocrm_connections в 0015)
# не появится, и первый же inbound-джоб упадёт на «relation does not exist».
"${SSH[@]}" "cd $DIR && docker compose -f deploy/docker-compose.prod.yml build"
"${SSH[@]}" "cd $DIR && docker compose -f deploy/docker-compose.prod.yml run --rm --no-deps api sh -c 'cd /app && bun run db:migrate'"
"${SSH[@]}" "cd $DIR && docker compose -f deploy/docker-compose.prod.yml up -d --remove-orphans"

# 5. Смоук: health API изнутри сети compose (снаружи он закрыт — и это правильно).
sleep 5
"${SSH[@]}" "cd $DIR && docker compose -f deploy/docker-compose.prod.yml exec -T api \
  bun -e \"fetch('http://localhost:3002/health').then(r=>r.text()).then(t=>{console.log('health:',t)})\""
echo "OK: деплой прошёл. Снаружи проверяй https://api.replyra.ai/health после настройки DNS."
