#!/usr/bin/env bash
# Восстановление боевой базы из ночного дампа.
#
#   deploy/restore-db.sh root@62.238.56.253            # проверить последний дамп
#   deploy/restore-db.sh root@62.238.56.253 --apply    # ВОССТАНОВИТЬ боевую базу
#
# Почему отдельный скрипт: резервная копия, которую никто ни разу не разворачивал,
# — это не резервная копия, а файл. Проверка выяснила, что дампов не было вообще
# (rsync --delete сносил каталог на каждом деплое), а когда они появились — файл
# с именем .sql.gz оказался несжатым, и очевидная команда `gunzip -c … | psql`
# падала. Оба случая всплыли бы в момент аварии, когда разбираться уже поздно.
#
# По умолчанию скрипт НИЧЕГО не трогает: он разворачивает дамп во временную базу,
# считает таблицы и строки и удаляет её. Это ответ на вопрос «а копия рабочая?».
set -euo pipefail

SERVER="${1:?usage: deploy/restore-db.sh root@SERVER_IP [--apply]}"
MODE="${2:-check}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/replyra_hetzner}"
SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new "$SERVER")

if [ "$MODE" = "--apply" ]; then
  echo "⚠️  ВОССТАНОВЛЕНИЕ БОЕВОЙ БАЗЫ. Текущие данные будут заменены содержимым дампа."
  printf "Введите 'да' для продолжения: "
  read -r answer
  [ "$answer" = "да" ] || { echo "отменено"; exit 1; }
fi

# shellcheck disable=SC2087
"${SSH[@]}" MODE="$MODE" bash -s <<'REMOTE'
set -euo pipefail
# Берём НАСТОЯЩИЙ файл, а не ссылку -latest: у неё du показывает нулевой
# размер, и проверка «а копия не пустая?» теряет смысл.
F=$(ls -1t /opt/replyra/backups/last/*.sql.gz 2>/dev/null | grep -v -- '-latest' | head -1 || true)
[ -n "$F" ] || F=$(ls -1t /opt/replyra/backups/last/*.sql.gz 2>/dev/null | head -1 || true)
[ -n "$F" ] || { echo "❌ дампов нет в /opt/replyra/backups/last — бэкапы не работают" >&2; exit 1; }

echo "дамп:   $F"
echo "размер: $(du -Lh "$F" | cut -f1)"
echo "создан: $(date -r "$F" '+%Y-%m-%d %H:%M')"
gzip -t "$F" || { echo "❌ архив битый" >&2; exit 1; }
echo "архив:  целый"

if [ "${MODE:-check}" = "--apply" ]; then
  TARGET=replyra
  echo "→ восстанавливаю в БОЕВУЮ базу $TARGET…"
else
  TARGET=replyra_restore_check
  echo "→ пробное восстановление во временную базу $TARGET (боевая не тронута)…"
  docker exec deploy-postgres-1 psql -U replyra -d postgres -c "DROP DATABASE IF EXISTS $TARGET;" >/dev/null
  docker exec deploy-postgres-1 psql -U replyra -d postgres -c "CREATE DATABASE $TARGET;" >/dev/null
fi

gzip -dc "$F" | docker exec -i deploy-postgres-1 psql -U replyra -d "$TARGET" > /tmp/restore.log 2>&1 || true
ERRORS=$(grep -ci '^ERROR' /tmp/restore.log || true)
echo "ошибок при восстановлении: ${ERRORS:-0}"
[ "${ERRORS:-0}" = "0" ] || grep -i '^ERROR' /tmp/restore.log | sort -u | head -5

echo "восстановлено таблиц: $(docker exec deploy-postgres-1 psql -U replyra -d "$TARGET" -tAc "select count(*) from information_schema.tables where table_schema='public';" | tr -d ' ')"
for t in workspaces "\"user\"" subscriptions agents conversations messages; do
  n=$(docker exec deploy-postgres-1 psql -U replyra -d "$TARGET" -tAc "select count(*) from $t;" 2>/dev/null | tr -d ' ' || echo '—')
  printf '  %-16s %s\n' "$t" "$n"
done

if [ "${MODE:-check}" != "--apply" ]; then
  docker exec deploy-postgres-1 psql -U replyra -d postgres -c "DROP DATABASE $TARGET;" >/dev/null
  echo "временная база удалена"
fi
REMOTE

echo "✅ готово"
