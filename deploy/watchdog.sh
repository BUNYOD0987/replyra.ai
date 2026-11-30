#!/bin/bash
# Сторож Replyra: раз в минуту (cron) проверяет сайт, API, контейнеры,
# диск и свежесть бэкапа. О сбое шлёт в Telegram владельцу через его же
# бота (token берёт из базы, в файле секретов нет). Повтор при длящейся
# проблеме — не чаще раза в 30 минут; при восстановлении — «всё ок».
#
# Установка на сервере:
#   * * * * * /opt/replyra/watchdog.sh >> /opt/replyra/watchdog.log 2>&1

set -u
STATE=/opt/replyra/watchdog.state
REPEAT_MINUTES=30
DISK_LIMIT=85
BACKUP_MAX_HOURS=26
PSQL="docker exec deploy-postgres-1 psql -U replyra -d replyra -tAc"

notify() {
  # Токен бота хранится зашифрованным (aes-256-gcm), расшифровать может только
  # код приложения — notify делает сам запрос из контейнера API: там есть и
  # ключ ENCRYPTION_KEY, и расшифровка (decryptSecret).
  docker exec deploy-api-1 bun -e '
    import { db, schema } from "/app/packages/db/src/index.ts"
    import { decryptSecret } from "@replyra/shared"
    import { eq, isNotNull } from "drizzle-orm"
    const [b] = await db.select().from(schema.telegramBots).where(isNotNull(schema.telegramBots.notifyChatId)).limit(1)
    if (!b) process.exit(0)
    const text = JSON.parse(process.argv[2]).text
    await fetch(`https://api.telegram.org/bot${decryptSecret(b.botTokenEncrypted)}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: b.notifyChatId, text }),
    })
  ' "{"text":$(printf '%s' "$1" | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read()))')}" >/dev/null 2>&1 || true
}

failures=()

# 1) Контейнеры: все шесть должны быть Up.
want="deploy-api-1 deploy-web-1 deploy-worker-1 deploy-postgres-1 deploy-redis-1 deploy-caddy-1"
for c in $want; do
  status=$(docker inspect --format '{{.State.Status}}' "$c" 2>/dev/null || echo missing)
  [ "$status" = "running" ] || failures+=("контейнер $c: $status")
done

# 2) API снаружи (через Caddy): health должен отвечать 200.
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://api.replyra.flexart.app/health || true)
[ "$code" = "200" ] || failures+=("API /health: HTTP $code")

# 3) Сайт снаружи: 200 или редирект (307 на /) — оба нормальны.
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://replyra.flexart.app/ || true)
case "$code" in 200|301|302|307|308) ;; *) failures+=("сайт: HTTP $code");; esac

# 4) Диск: занятость корня.
used=$(df --output=pcent / | tail -1 | tr -dc '0-9')
[ "$used" -lt "$DISK_LIMIT" ] 2>/dev/null || failures+=("диск занят на ${used:-?}%")

# 5) Бэкап за последние BACKUP_MAX_HOURS часов.
latest=$(ls -t /opt/replyra/backups/daily/*.sql.gz 2>/dev/null | head -1)
if [ -n "${latest:-}" ]; then
  age=$(( ( $(date +%s) - $(stat -c %Y "$latest") ) / 3600 ))
  [ "$age" -le "$BACKUP_MAX_HOURS" ] || failures+=("бэкап старый: ${age}ч")
else
  failures+=("бэкапов нет")
fi

now=$(date +%s)
if [ ${#failures[@]} -eq 0 ]; then
  if [ -f "$STATE" ]; then
    rm -f "$STATE"
    notify "✅ Replyra снова в порядке: $(hostname), $(date '+%H:%M %d.%m')"
  fi
  exit 0
fi

msg="🚨 Replyra: ${failures[*]}"
if [ -f "$STATE" ]; then
  last=$(cat "$STATE" 2>/dev/null || echo 0)
  [ $(( now - last )) -lt $(( REPEAT_MINUTES * 60 )) ] && exit 0
fi

echo "$now" > "$STATE"
notify "$msg ($(date '+%H:%M %d.%m'))"

