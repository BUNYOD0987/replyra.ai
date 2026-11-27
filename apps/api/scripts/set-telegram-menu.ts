import { db, schema } from "@replyra/db"
import { decryptSecret } from "@replyra/shared"

/**
 * Одноразовый скрипт: проставить кнопку меню «Кабинет» всем подключённым
 * Telegram-ботам. Новые боты получают её автоматически при подключении
 * (services/telegram.ts → connectBot), а старые — только этим скриптом.
 *
 * Запуск на сервере: docker compose exec api bun scripts/set-telegram-menu.ts
 * Безопасен для повторного запуска: setChatMenuButton идемпотентен.
 */

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000"
const BASE = WEB_URL.replace(/\/+$/, "")

const bots = await db.select().from(schema.telegramBots)
let ok = 0
let failed = 0
for (const bot of bots) {
  if (bot.status === "deleted") continue
  const token = decryptSecret(bot.botTokenEncrypted)
  const url = `${BASE}/ru/miniapp?bot=${bot.id}`
  const res = await fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      menu_button: { type: "web_app", text: "Кабинет", web_app: { url } },
    }),
  })
    .then((r) => r.json())
    .catch(() => ({ ok: false }))
  if (res?.ok) {
    ok++
    console.log(`ok   @${bot.botUsername ?? bot.id} → ${url}`)
  } else {
    failed++
    console.error(
      `fail @${bot.botUsername ?? bot.id} (${res?.error_code ?? "?"} ${res?.description ?? ""})`,
    )
  }
}
console.log(`\nитог: ${ok} ok, ${failed} failed из ${bots.length}`)
process.exit(failed > 0 ? 1 : 0)
