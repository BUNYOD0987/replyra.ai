// Относительные пути: scripts/ не входит ни в один workspace (см. seed-demo.ts).
import { db, schema } from "../packages/db/src/index"
import { decryptSecret } from "../packages/shared/src/crypto"

/**
 * Переустановка вебхуков Telegram на текущий API_PUBLIC_URL.
 *
 * Адрес вебхука хранится не у нас, а у Telegram: он записывается один раз,
 * при подключении бота, и переживает любой деплой. Поэтому смена
 * API_PUBLIC_URL — переезд на домен, откат домена — оставляет уже
 * подключённых ботов стучаться на СТАРЫЙ адрес. Пока старый адрес жив, это
 * незаметно; в день, когда он умирает, боты просто замолкают, и в логах
 * нашего API при этом пусто: запросы до него не доходят.
 *
 * Скрипт сверяет фактический адрес у Telegram (getWebhookInfo) с тем, каким
 * он должен быть сейчас, и переставляет только расходящиеся. Секрет берётся
 * из БД тот же самый, что там лежит, — иначе вебхук начнёт отбрасывать
 * входящие как чужие (та же ловушка описана в services/telegram.ts).
 *
 * Токены и секреты не печатаются: только @username и адреса.
 *
 * Запуск в проде:
 *   docker compose --env-file .env.prod -f deploy/docker-compose.prod.yml \
 *     run --rm --no-deps api sh -c "cd /app && bun run scripts/resync-telegram-webhooks.ts"
 *
 * Сухой прогон (ничего не меняет, только показывает расхождения):
 *   ... bun run scripts/resync-telegram-webhooks.ts --dry-run
 */

const DRY = process.argv.includes("--dry-run")
const API_PUBLIC_URL = (process.env.API_PUBLIC_URL ?? "").trim().replace(/\/+$/, "")

if (!/^https:\/\//.test(API_PUBLIC_URL)) {
  console.error(`API_PUBLIC_URL должен быть https, сейчас: ${API_PUBLIC_URL || "(пусто)"}`)
  console.error("Telegram принимает вебхук только по https — setWebhook не пройдёт.")
  process.exit(1)
}

const bots = await db.select().from(schema.telegramBots)
const active = bots.filter((b) => b.status === "active")
console.log(`Ботов в базе: ${bots.length}, активных: ${active.length}`)
console.log(`Целевой адрес: ${API_PUBLIC_URL}/telegram/webhook/<id>`)
console.log(DRY ? "Режим: сухой прогон, ничего не меняю.\n" : "")

let moved = 0
let already = 0
let failed = 0

for (const bot of active) {
  const label = `@${bot.botUsername}`
  let token: string
  try {
    token = decryptSecret(bot.botTokenEncrypted)
  } catch {
    console.log(`❌ ${label}: токен не расшифровывается (ENCRYPTION_KEY сменился?)`)
    failed++
    continue
  }

  const want = `${API_PUBLIC_URL}/telegram/webhook/${bot.id}`
  const info = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`)
    .then((r) => r.json())
    .catch(() => ({ ok: false }))

  if (!info.ok) {
    console.log(`❌ ${label}: getWebhookInfo не ответил (токен отозван у BotFather?)`)
    failed++
    continue
  }

  const have: string = info.result?.url ?? ""
  if (have === want) {
    console.log(`· ${label}: уже на месте`)
    already++
    continue
  }

  console.log(`→ ${label}: ${have || "(вебхука нет)"}`)
  console.log(`   станет ${want}`)
  if (DRY) continue

  const set = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: want,
      secret_token: bot.webhookSecret,
      allowed_updates: ["message"],
    }),
  })
    .then((r) => r.json())
    .catch(() => ({ ok: false, description: "сеть" }))

  if (set.ok) {
    console.log("   ✅ переставлен")
    moved++
  } else {
    console.log(`   ❌ setWebhook отказал: ${set.description ?? "без причины"}`)
    failed++
  }
}

console.log(
  `\nИтог: переставлено ${moved}, уже верных ${already}, с ошибкой ${failed}.${DRY ? " (сухой прогон)" : ""}`,
)
process.exit(failed > 0 ? 1 : 0)
