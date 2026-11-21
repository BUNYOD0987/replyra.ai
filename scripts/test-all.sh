#!/usr/bin/env bash
#
# Единственный честный способ прогнать все тесты разом: `bun run test`.
#
# `bun test` из корня врёт — показывает под сотню падений там, где сломанного
# кода нет. Причины две, обе про окружение:
#
#  1. Наборы apps/api сквозные: они регистрируют настоящих пользователей и
#     гоняют состояния Payme и Click по живой базе. Без API на :3002 они падают
#     с «Unable to connect», а knowledge.test.ts ждёт ещё и воркер очередей —
#     без него источник знаний не доходит до ready. Вместе с ним краснеет тест
#     изоляции арендаторов, причём на утверждении «A находит своё», а не
#     «B видит чужое»: строка читается как дыра в безопасности, хотя это просто
#     непущенный воркер.
#
#  2. Реестр mock.module в bun — один на процесс. Файл apps/queue, который
#     мокает @replyra/db, ломает соседние файлы того же прогона: они падают на
#     импортах вида «Export named 'MAX_WORKFLOW_STEPS' not found». Поэтому
#     apps/queue идёт по одному файлу на процесс — как в CI.
#
# Скрипт поднимает недостающее сам и гасит за собой только то, что поднял:
# уже запущенные вручную API или воркер он переиспользует и не трогает.
#
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$PWD"
LOGS="$(mktemp -d)"
API_PID=""
WORKER_PID=""
FAILED=()
TOTAL_PASS=0
TOTAL_FAIL=0

# Гасим вместе с потомками: `( cd … && bun … ) &` даёт в $! номер подоболочки,
# а слушает порт её ребёнок — убийство одного только родителя оставляло API и
# воркер висеть на :3002 и :3020 до конца сеанса.
kill_tree() {
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child"; done
  kill "$pid" 2>/dev/null || true
}

cleanup() {
  [ -n "$API_PID" ] && kill_tree "$API_PID"
  [ -n "$WORKER_PID" ] && kill_tree "$WORKER_PID"
  return 0
}
trap cleanup EXIT

listening() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

require() {
  if ! listening "$2"; then
    echo "✗ $1 не отвечает на :$2 — подними его и повтори." >&2
    exit 1
  fi
  echo "  $1 на :$2"
}

# Прогоняет один набор и копит счёт. Код возврата bun — источник правды,
# цифры парсим только чтобы показать человеку итог.
run_suite() {
  local label="$1" dir="$2"
  shift 2
  local log="$LOGS/${label//\//_}.log"
  local status=0
  (cd "$ROOT/$dir" && bun test "$@") >"$log" 2>&1 || status=$?
  local pass fail
  pass=$(grep -oE '^ *[0-9]+ pass' "$log" | grep -oE '[0-9]+' | tail -1 || true)
  fail=$(grep -oE '^ *[0-9]+ fail' "$log" | grep -oE '[0-9]+' | tail -1 || true)
  TOTAL_PASS=$((TOTAL_PASS + ${pass:-0}))
  TOTAL_FAIL=$((TOTAL_FAIL + ${fail:-0}))
  if [ "$status" -ne 0 ]; then
    FAILED+=("$label")
    printf '  ✗ %-26s %s pass, %s fail — %s\n' "$label" "${pass:-0}" "${fail:-0}" "$log"
  else
    printf '  ✓ %-26s %s pass\n' "$label" "${pass:-0}"
  fi
}

echo "Окружение:"
require Postgres 5432
require Redis 6379

if listening 3002; then
  echo "  API на :3002 (уже запущен — переиспользую)"
else
  # Оплата спрятана в продукте флагом PAYMENTS_READY, но код провайдеров жив и
  # обязан оставаться проверенным: тесты Payme и Click гоняют его по живой базе.
  # Поэтому стенд поднимаем с включённым флагом — иначе набор billing начнёт
  # молча проверять «оплата выключена» вместо самой оплаты.
  (cd "$ROOT/apps/api" && PAYMENTS_READY=true POLAR_WEBHOOK_SECRET="$(printf 'test_polar_webhook_secret' | base64)" bun run src/index.ts >"$LOGS/api.log" 2>&1) &
  API_PID=$!
  for _ in $(seq 1 60); do
    curl -sf http://localhost:3002/health >/dev/null 2>&1 && break
    sleep 1
  done
  if ! curl -sf http://localhost:3002/health >/dev/null 2>&1; then
    echo "✗ API не поднялся:" >&2
    cat "$LOGS/api.log" >&2
    exit 1
  fi
  echo "  API на :3002 (поднял сам)"
fi

if listening 3020; then
  echo "  Воркер на :3020 (уже запущен — переиспользую)"
else
  (cd "$ROOT/apps/queue" && bun run src/index.ts >"$LOGS/worker.log" 2>&1) &
  WORKER_PID=$!
  for _ in $(seq 1 60); do
    curl -sf http://localhost:3020/health >/dev/null 2>&1 && break
    sleep 1
  done
  if ! curl -sf http://localhost:3020/health >/dev/null 2>&1; then
    echo "✗ Воркер не поднялся:" >&2
    cat "$LOGS/worker.log" >&2
    exit 1
  fi
  echo "  Воркер на :3020 (поднял сам)"
fi

# Без ключа шлюза chat и knowledge не могут ничего проверить: первый стримит
# ответ модели, второй ждёт настоящие эмбеддинги. CI их по той же причине
# пропускает — но пропуск называется вслух, чтобы дыра оставалась видимой.
SKIP_AI=0
if [ -z "${AI_GATEWAY_API_KEY:-}" ] && ! grep -qE '^AI_GATEWAY_API_KEY=.+' "$ROOT/.env" 2>/dev/null; then
  SKIP_AI=1
fi

echo
echo "Герметичные наборы:"
# packages/ai/tests/handoff-gaps через tools тянет @replyra/db, а клиент базы
# падает при импорте без DATABASE_URL. В CI переменная задана, локально из
# каталога пакета .env не виден — набор падал «Unhandled error between tests».
# postgres() ленивый и без запроса не подключается, так что заглушки хватает;
# случайный запрос из герметичного теста упадёт на закрытом порту, как и должен.
for pkg in packages/shared packages/queues packages/db packages/ai apps/web; do
  DATABASE_URL="${DATABASE_URL:-postgres://hermetic@127.0.0.1:1/none}" run_suite "$pkg" "$pkg"
done

echo
echo "apps/queue — по файлу на процесс:"
for f in "$ROOT"/apps/queue/tests/*.test.ts; do
  run_suite "queue/$(basename "$f" .test.ts)" apps/queue "tests/$(basename "$f")"
done

echo
echo "apps/api — сквозные, по файлу:"
for f in "$ROOT"/apps/api/tests/*.test.ts; do
  name=$(basename "$f")
  if [ "$SKIP_AI" -eq 1 ]; then
    case "$name" in
      chat.test.ts | knowledge.test.ts)
        echo "  ─ пропуск $name (нет AI_GATEWAY_API_KEY)"
        continue
        ;;
    esac
  fi
  run_suite "api/$(basename "$name" .test.ts)" apps/api "tests/$name" --timeout 30000
done

echo
if [ ${#FAILED[@]} -eq 0 ]; then
  echo "✓ всё зелёное: $TOTAL_PASS pass, 0 fail"
else
  echo "✗ $TOTAL_PASS pass, $TOTAL_FAIL fail — упало: ${FAILED[*]}"
  echo "  логи: $LOGS"
  exit 1
fi
