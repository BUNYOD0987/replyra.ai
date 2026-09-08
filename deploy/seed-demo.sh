#!/usr/bin/env bash
# Засеять демо-базу лендинга на боевом сервере одной командой:
#   deploy/seed-demo.sh root@62.238.56.253 ваш@email
#
# Почему отдельный скрипт: прод-Postgres наружу не торчит (и правильно), поэтому
# scripts/seed-demo.ts должен выполняться ВНУТРИ контейнера api, где есть и
# DATABASE_URL, и AI_GATEWAY_API_KEY. Команда для этого длинная и её легко
# набрать с ошибкой — держим её здесь.
#
# Сидер привязывает демо-воркспейс к существующему пользователю, поэтому email
# должен быть уже зарегистрирован в проде.
set -euo pipefail

cd "$(dirname "$0")/.."

SERVER="${1:?usage: deploy/seed-demo.sh root@SERVER_IP owner@email}"
OWNER_EMAIL="${2:?usage: deploy/seed-demo.sh root@SERVER_IP owner@email}"
DIR=/opt/replyra
SSH_KEY="${SSH_KEY:-$HOME/.ssh/replyra_hetzner}"
SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new "$SERVER")
COMPOSE="docker compose --env-file .env.prod -f deploy/docker-compose.prod.yml"

echo "→ Засеваю демо-базу для ${OWNER_EMAIL}…"
OUT=$("${SSH[@]}" "cd $DIR && $COMPOSE run --rm api sh -c 'cd /app && bun run scripts/seed-demo.ts $OWNER_EMAIL'")
echo "$OUT"

WS=$(printf '%s' "$OUT" | grep -oE 'DEMO_WORKSPACE_ID=[0-9a-f-]+' | tail -1 | cut -d= -f2 || true)
if [ -z "$WS" ]; then
  echo "❌ Сидер не напечатал DEMO_WORKSPACE_ID — смотри вывод выше." >&2
  exit 1
fi

echo "→ Прописываю DEMO_WORKSPACE_ID на сервере и локально…"
# На сервере: заменить существующую строку или дописать.
"${SSH[@]}" "cd $DIR && (grep -q '^DEMO_WORKSPACE_ID=' .env.prod \
  && sed -i 's|^DEMO_WORKSPACE_ID=.*|DEMO_WORKSPACE_ID=$WS|' .env.prod \
  || echo 'DEMO_WORKSPACE_ID=$WS' >> .env.prod)"

# Локально в .env.deploy — иначе следующий деплой перезапишет .env.prod и демо
# снова отключится. Именно так оно и терялось раньше.
if [ -f .env.deploy ]; then
  if grep -q '^DEMO_WORKSPACE_ID=' .env.deploy; then
    sed -i '' "s|^DEMO_WORKSPACE_ID=.*|DEMO_WORKSPACE_ID=$WS|" .env.deploy 2>/dev/null \
      || sed -i "s|^DEMO_WORKSPACE_ID=.*|DEMO_WORKSPACE_ID=$WS|" .env.deploy
  else
    printf '\nDEMO_WORKSPACE_ID=%s\n' "$WS" >> .env.deploy
  fi
fi

echo "→ Перезапускаю api, чтобы он увидел переменную…"
"${SSH[@]}" "cd $DIR && $COMPOSE up -d api"

sleep 4
echo "→ Проверка:"
API_URL="$(grep -E '^API_PUBLIC_URL=' .env.deploy 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')"
API_URL="${API_URL:-https://62-238-56-253.sslip.io}"
curl -sS "$API_URL/demo/questions" \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print('   демо включено:', d['enabled'])"
curl -sS -X POST "$API_URL/demo/ask" \
  -H 'Content-Type: application/json' -d '{"q":"hours"}' \
  | head -c 200
echo
echo "✅ Готово. Блок «Спросите сами» на лендинге должен ожить."
