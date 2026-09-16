#!/usr/bin/env bash
# Ворота CI перед релизом: на прод едет только коммит, на котором CI зелёный.
#
# CI проверяет то, чего не видно на машине разработчика: Linux и Bun той же
# версии, что на проде (1.3.14), тесты API на чистой базе. 16.09 три релиза
# подряд ушли с красным CI — на проде не читалась windows-1251, а локально
# (Bun 1.4) всё было зелёным.
#
# Коммит уходит в ветку release-candidate, а не в main: пуш в main сразу
# пересобирает web на Vercel, и ждать CI после него уже поздно. Vercel эту
# ветку не собирает (apps/web/vercel.json → git.deploymentEnabled).
#
#   scripts/ci-gate.sh [коммит]   — по умолчанию HEAD
set -euo pipefail
cd "$(dirname "$0")/.."

SHA="$(git rev-parse "${1:-HEAD}")"
SHORT="${SHA:0:7}"
BRANCH="release-candidate"
WAIT_START_S=120 # сколько ждать, пока GitHub заметит пуш и создаст прогон
WAIT_CI_S=900    # потолок на сам прогон: зависший раннер не должен вешать релиз

if ! command -v gh >/dev/null; then
  echo "❌ Нет gh — CI не проверить. Выпустить без проверок: SKIP_CHECKS=1." >&2
  exit 1
fi

# Самый свежий прогон CI на этом коммите — с любой ветки: тот же коммит = тот же код.
run_for_sha() {
  gh run list --workflow CI --commit "$SHA" --limit 1 --json databaseId -q '.[0].databaseId // empty'
}

ID="$(run_for_sha)"
if [ -n "$ID" ]; then
  echo "▶ CI для $SHORT уже запускался — беру его результат."
else
  echo "▶ CI: отправляю $SHORT в $BRANCH и жду прогон (~3 мин)…"
  # GitHub на каждый пуш в ветку без PR печатает «Create a pull request» — шум.
  git push -q -f origin "$SHA:refs/heads/$BRANCH" 2>&1 | { grep -v '^remote:' || true; }
  for ((t = 0; t < WAIT_START_S; t += 5)); do
    sleep 5
    ID="$(run_for_sha || true)"
    [ -n "$ID" ] && break
  done
  if [ -z "$ID" ]; then
    echo "❌ GitHub не запустил CI за $WAIT_START_S с — релиз остановлен, main не тронут." >&2
    exit 1
  fi
fi

URL="$(gh run view "$ID" --json url -q .url)"
echo "  $URL"

STATUS="" CONCLUSION=""
for ((t = 0; ; t += 10)); do
  # Сетевой сбой gh не валит релиз сразу — просто спрашиваем снова.
  read -r STATUS CONCLUSION < <(gh run view "$ID" --json status,conclusion \
    -q '"\(.status) \(.conclusion)"' 2>/dev/null || echo "unknown")
  [ "$STATUS" = "completed" ] && break
  if ((t >= WAIT_CI_S)); then
    echo "❌ CI идёт дольше $((WAIT_CI_S / 60)) мин — релиз остановлен, main не тронут." >&2
    exit 1
  fi
  sleep 10
done

if [ "$CONCLUSION" = "success" ]; then
  echo "✅ CI зелёный на $SHORT."
  exit 0
fi

echo "❌ CI $CONCLUSION на $SHORT — релиз остановлен: прод и main не тронуты, коммит остался локально." >&2
gh run view "$ID" --json jobs \
  -q '.jobs[].steps[] | select(.conclusion == "failure") | "   упал шаг: \(.name)"' >&2 || true
echo "   Лог: gh run view $ID --log-failed" >&2
echo "   Сбой случайный? gh run rerun $ID — и снова bun run ship." >&2
exit 1
