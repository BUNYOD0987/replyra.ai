#!/usr/bin/env bash
# Релиз одной командой: bun run ship "fix(...): что сделал"
#
# Делает по порядку:
#   1. быстрые ворота — biome + типы (SKIP_CHECKS=1 пропускает, для хотфиксов);
#   2. git add + commit (сообщение — первый аргумент, без него — авто);
#   3. scripts/ci-gate.sh — ждём зелёный CI на коммите (SKIP_CHECKS=1 пропускает);
#   4. deploy/deploy.sh → API, воркер и сайт на Hetzner;
#   5. внешний health-чек тем же путём, каким ходит браузер;
#   6. git push → Vercel сам пересобирает свою копию сайта с main (запасная:
#      на неё можно вернуть домен одной DNS-записью).
#
# Любой упавший шаг останавливает всё: в прод не уедет то, что не прошло
# проверки, и не будет пуша без деплоя API (иначе web и API разъедутся).
set -euo pipefail
cd "$(dirname "$0")/.."

SERVER="${SHIP_SERVER:-root@62.238.56.253}"
MSG="${1:-}"

# Прод собирается только с main: Vercel слушает его, а deploy.sh льёт рабочую
# копию как есть — релиз из ветки разъехался бы с тем, что увидит Vercel.
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [ "$BRANCH" != "main" ]; then
  echo "❌ Ты на ветке «$BRANCH», прод живёт на main. Смёржи и запусти снова." >&2
  exit 1
fi

# main на GitHub мог уйти вперёд (слили PR в вебе). Без этой проверки релиз
# задеплоил бы API и упал только на последнем `git push` — прод впереди main.
git fetch -q origin main
if ! git merge-base --is-ancestor origin/main HEAD; then
  echo "❌ origin/main ушёл вперёд — сначала git pull --rebase, потом снова." >&2
  exit 1
fi

if [ "${SKIP_CHECKS:-}" != "1" ]; then
  echo "▶ Проверки (SKIP_CHECKS=1 — пропустить)…"
  bun run lint
  bunx turbo check-types
fi

# Локальный кэш turbo сам не чистится: к 24.10 он съел 49 ГБ (копия .next на
# каждую сборку с июля). Держим только последнюю неделю.
find .turbo/cache -type f -mtime +7 -delete 2>/dev/null || true

# FULL=1 — максимальный режим: перед релизом гоняем все тесты. Стенд
# test-all.sh поднимает сам; это ~минуты, поэтому не по умолчанию.
if [ "${FULL:-}" = "1" ]; then
  echo "▶ Полный прогон тестов…"
  bun run test
fi

if [ -n "$(git status --porcelain)" ]; then
  if [ -z "$MSG" ]; then
    # Авто-сообщение честно говорит, что это машинный коммит, и чем он занят.
    N="$(git status --porcelain | wc -l | tr -d ' ')"
    FILES="$(git status --porcelain | awk '{print $2}' | head -3 | xargs -n1 basename | paste -sd ', ' -)"
    MSG="chore(ship): $N файл(ов) — $FILES"
  fi
  git add -A
  git commit -m "$MSG"
else
  echo "ℹ️  Нечего коммитить — пушу и деплою то, что есть."
fi

# CI до деплоя: красный прогон останавливает релиз раньше, чем что-то уедет.
if [ "${SKIP_CHECKS:-}" != "1" ]; then
  ./scripts/ci-gate.sh
else
  echo "⚠️  SKIP_CHECKS=1 — CI не ждём."
fi

# СНАЧАЛА API, ПОТОМ пуш — порядок принципиален. Пуш немедленно запускает
# пересборку web на Vercel, и если деплой API падал уже после пуша, свежий web
# несколько минут работал против старого API, а откатывать было нечего: main
# уже уехал. Теперь упавший деплой останавливает релиз до пуша — прод остаётся
# целым, а починить нужно только рабочую копию.
./deploy/deploy.sh "$SERVER"

# Адрес берём из .env.deploy (API_PUBLIC_URL) — тот же, что видит браузер.
# Пока переменной нет, остаётся прежний бездоменный адрес: Caddy отвечает по
# обоим, так что проверка верна и до, и после переезда на домен.
API_HEALTH_URL="$(grep -E '^API_PUBLIC_URL=' .env.deploy 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')"
echo "▶ Внешний health… (${API_HEALTH_URL:-https://62-238-56-253.sslip.io})"
curl -fsS --max-time 20 "${API_HEALTH_URL:-https://62-238-56-253.sslip.io}/health"
echo
# Сайт — тем же путём: домен, TLS, Caddy, контейнер. Смоук внутри deploy.sh
# видит только контейнер и не заметил бы, например, сломанный сертификат.
WEB_HEALTH_URL="$(grep -E '^WEB_URL=' .env.deploy 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' || true)"
if [ -n "$WEB_HEALTH_URL" ]; then
  echo "▶ Сайт снаружи… ($WEB_HEALTH_URL)"
  curl -fsS --max-time 30 -o /dev/null -w "сайт: HTTP %{http_code} за %{time_total} с\n" "$WEB_HEALTH_URL/ru"
fi

git push origin main
echo "✅ Релиз готов: API, воркер и сайт на сервере обновлены; запасная копия сайта на Vercel пересобирается (~2 мин)."
