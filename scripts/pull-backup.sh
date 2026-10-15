#!/bin/sh
# Вторая копия базы Replyra — на этом компьютере, на другом железе.
#
# Ночные дампы (03:00, контейнер deploy-db-backup-1) лежат в /opt/replyra/backups
# на том же диске, что и сама база: отказ диска, удаление сервера или взлом
# хоста уносили бы и базу, и все её копии. Этот скрипт забирает свежий дамп
# сюда, проверяет, что это целый gzip, и хранит последние 14.
#
# Запуск руками: sh scripts/pull-backup.sh
# Каждый день — deploy/com.replyra.pull-backup.plist (см. комментарий в нём).
set -e
DIR="$HOME/Backups/replyra"
KEEP=14
mkdir -p "$DIR"
OUT="$DIR/replyra-$(date +%Y%m%d-%H%M).sql.gz"
scp -q -i "$HOME/.ssh/replyra_hetzner" -o BatchMode=yes -o ConnectTimeout=20 \
  root@62.238.56.253:/opt/replyra/backups/daily/replyra-latest.sql.gz "$OUT"
# Пустой или битый файл — не копия: удаляем и падаем, старые не трогаем.
if ! gunzip -t "$OUT" 2>/dev/null || [ "$(wc -c <"$OUT")" -lt 1024 ]; then
  rm -f "$OUT"
  echo "дамп битый или пустой — копия не сохранена" >&2
  exit 1
fi
ls -1t "$DIR"/replyra-*.sql.gz | tail -n +$((KEEP + 1)) | xargs -r rm --
echo "готово: $OUT ($(wc -c <"$OUT" | tr -d ' ') байт)"
