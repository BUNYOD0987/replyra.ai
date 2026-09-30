#!/usr/bin/env bash
# Восстановление боевой базы из ночного дампа.
#
#   deploy/restore-db.sh root@62.238.56.253                      # проверить последний дамп
#   deploy/restore-db.sh root@62.238.56.253 --list               # какие дампы есть
#   deploy/restore-db.sh root@62.238.56.253 --check weekly/replyra-202639.sql.gz
#   deploy/restore-db.sh root@62.238.56.253 --apply              # ВОССТАНОВИТЬ из последнего
#   deploy/restore-db.sh root@62.238.56.253 --apply daily/replyra-20260927.sql.gz
#
# Дамп задаётся путём внутри /opt/replyra/backups (daily/, weekly/, monthly/,
# last/ или страховочный pre-restore-*.sql.gz). Без него берётся самый свежий
# из last/ — там всего два последних дня, и если порча попала в базу раньше
# ночного дампа, свежий её уже содержит: нужен дамп постарше.
#
# Почему отдельный скрипт: резервная копия, которую никто ни разу не разворачивал,
# — это не резервная копия, а файл. Проверка выяснила, что дампов не было вообще
# (rsync --delete сносил каталог на каждом деплое), а когда они появились — файл
# с именем .sql.gz оказался несжатым, и очевидная команда `gunzip -c … | psql`
# падала. Оба случая всплыли бы в момент аварии, когда разбираться уже поздно.
#
# По умолчанию скрипт НИЧЕГО не трогает: он разворачивает дамп во временную базу,
# считает таблицы и строки и удаляет её. Это ответ на вопрос «а копия рабочая?».
#
# --apply:
#   - останавливает API и воркер: иначе они пишут в базу между DROP и COPY, их
#     запросы падают, а таблицы восстанавливаются наполовину; запускает их снова
#     при любом исходе;
#   - сначала снимает страховочный дамп текущей базы (pre-restore-*.sql.gz) —
#     восстановление не из того файла можно откатить им же;
#   - льёт дамп одной транзакцией с остановкой на первой ошибке: база либо
#     восстановлена целиком, либо осталась как была. Раньше ошибки только
#     считались, psql шёл дальше, и «✅ готово» печаталось и после частичного
#     восстановления.
set -euo pipefail

SERVER="${1:?usage: deploy/restore-db.sh root@SERVER_IP [--check|--list|--apply] [ДАМП]}"
MODE="${2:---check}"
DUMP="${3:-}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/replyra_hetzner}"
SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new "$SERVER")

case "$MODE" in
  check | --check) MODE=--check ;;
  --list | --apply) ;;
  *) echo "неизвестный режим: $MODE (--check, --list или --apply)" >&2; exit 2 ;;
esac

# Имя дампа уходит в командную строку ssh, а её разбирает удалённый shell.
# Поэтому только безопасные символы и никаких выходов из каталога бэкапов.
if [ -n "$DUMP" ]; then
  if ! [[ "$DUMP" =~ ^[A-Za-z0-9._/-]+$ ]] || [[ "$DUMP" == *..* ]]; then
    echo "недопустимое имя дампа: $DUMP" >&2
    exit 2
  fi
fi

if [ "$MODE" = "--apply" ]; then
  echo "⚠️  ВОССТАНОВЛЕНИЕ БОЕВОЙ БАЗЫ из ${DUMP:-самого свежего дампа в last/}."
  echo "    Текущие данные будут заменены содержимым дампа, API и воркер на это время остановятся."
  printf "Введите 'да' для продолжения: "
  read -r answer
  [ "$answer" = "да" ] || { echo "отменено"; exit 1; }
fi

# shellcheck disable=SC2087
if ! "${SSH[@]}" MODE="$MODE" DUMP="$DUMP" bash -s <<'REMOTE'; then
set -euo pipefail
DIR="${DIR:-/opt/replyra}"
BACKUPS="$DIR/backups"
PG=deploy-postgres-1
COMPOSE=(docker compose --env-file .env.prod -f deploy/docker-compose.prod.yml)

if [ "$MODE" = "--list" ]; then
  echo "дампы в $BACKUPS (путь для третьего аргумента):"
  (cd "$BACKUPS" && find . -type f -name '*.sql.gz' | sed 's#^\./##' | sort) | while read -r f; do
    printf '  %-48s %6s  %s\n' "$f" "$(du -h "$BACKUPS/$f" | cut -f1)" "$(date -r "$BACKUPS/$f" '+%Y-%m-%d %H:%M')"
  done
  exit 0
fi

if [ -n "${DUMP:-}" ]; then
  case "$DUMP" in
    /*) F="$DUMP" ;;
    *) F="$BACKUPS/$DUMP" ;;
  esac
  [ -f "$F" ] || { echo "❌ нет такого дампа: $F (список — режим --list)" >&2; exit 1; }
  case "$(realpath "$F")" in
    "$(realpath "$BACKUPS")"/*) ;;
    *) echo "❌ дамп должен лежать в $BACKUPS: $F" >&2; exit 1 ;;
  esac
else
  # Берём НАСТОЯЩИЙ файл, а не ссылку -latest: у неё du показывает нулевой
  # размер, и проверка «а копия не пустая?» теряет смысл.
  F=$(ls -1t "$BACKUPS"/last/*.sql.gz 2>/dev/null | grep -v -- '-latest' | head -1 || true)
  [ -n "$F" ] || F=$(ls -1t "$BACKUPS"/last/*.sql.gz 2>/dev/null | head -1 || true)
  [ -n "$F" ] || { echo "❌ дампов нет в $BACKUPS/last — бэкапы не работают" >&2; exit 1; }
fi

echo "дамп:   $F"
echo "размер: $(du -Lh "$F" | cut -f1)"
echo "создан: $(date -r "$F" '+%Y-%m-%d %H:%M')"
gzip -t "$F" || { echo "❌ архив битый" >&2; exit 1; }
echo "архив:  целый"

if [ "$MODE" = "--apply" ]; then
  TARGET=replyra
  cd "$DIR"
  # Код выхода сохраняем: иначе успешный start подменил бы им провал восстановления.
  trap 'rc=$?; echo "→ запускаю API и воркер…"; "${COMPOSE[@]}" start api worker; exit $rc' EXIT
  echo "→ останавливаю API и воркер…"
  "${COMPOSE[@]}" stop api worker
  SAFETY="$BACKUPS/pre-restore-$(date +%Y%m%d-%H%M%S).sql.gz"
  docker exec "$PG" pg_dump -U replyra -d "$TARGET" --clean --if-exists -Z 6 > "$SAFETY"
  gzip -t "$SAFETY"
  echo "страховка: текущая база сохранена в $SAFETY ($(du -h "$SAFETY" | cut -f1))"
  echo "→ восстанавливаю в БОЕВУЮ базу ${TARGET}…"
else
  TARGET=replyra_restore_check
  echo "→ пробное восстановление во временную базу $TARGET (боевая не тронута)…"
  docker exec "$PG" psql -U replyra -d postgres -c "DROP DATABASE IF EXISTS $TARGET;" >/dev/null
  docker exec "$PG" psql -U replyra -d postgres -c "CREATE DATABASE $TARGET;" >/dev/null
fi

# Одна транзакция и остановка на первой ошибке: при сбое Postgres откатывает всё,
# и база остаётся ровно такой, какой была до запуска.
if ! gzip -dc "$F" \
  | docker exec -i "$PG" psql -U replyra -d "$TARGET" -q -v ON_ERROR_STOP=1 --single-transaction \
    > /tmp/restore.log 2>&1; then
  echo "❌ восстановление прервано на ошибке — транзакция откатилась, база $TARGET НЕ восстановлена:" >&2
  grep -i 'ERROR' /tmp/restore.log | head -5 >&2 || tail -5 /tmp/restore.log >&2
  if [ "$MODE" != "--apply" ]; then
    docker exec "$PG" psql -U replyra -d postgres -c "DROP DATABASE IF EXISTS $TARGET;" >/dev/null
  fi
  exit 1
fi
echo "восстановлено без ошибок"

echo "восстановлено таблиц: $(docker exec "$PG" psql -U replyra -d "$TARGET" -tAc "select count(*) from information_schema.tables where table_schema='public';" | tr -d ' ')"
for t in workspaces "\"user\"" subscriptions agents conversations messages; do
  n=$(docker exec "$PG" psql -U replyra -d "$TARGET" -tAc "select count(*) from $t;" 2>/dev/null | tr -d ' ' || echo '—')
  printf '  %-16s %s\n' "$t" "$n"
done

if [ "$MODE" != "--apply" ]; then
  docker exec "$PG" psql -U replyra -d postgres -c "DROP DATABASE $TARGET;" >/dev/null
  echo "временная база удалена"
fi
REMOTE
  echo "❌ не готово — причина в выводе выше" >&2
  exit 1
fi

echo "✅ готово"
