import { count, eq } from "drizzle-orm"
// One-off: count existing TG/IG/WA records to decide if ENCRYPTION_KEY rotation
// would invalidate already-encrypted tokens. Safe to delete after use.
import { db, schema } from "../packages/db/src"

async function main() {
  for (const [name, table] of [
    ["telegram_bots", schema.telegramBots],
    ["instagram_accounts", schema.instagramAccounts],
    ["whatsapp_accounts", schema.whatsappAccounts],
    ["workspaces", schema.workspaces],
    ["users", schema.users],
  ] as const) {
    try {
      const rows = await db.select({ n: count() }).from(table)
      console.log(`${name}: ${rows[0]?.n ?? "?"} строк`)
    } catch (e) {
      console.log(`${name}: ошибка (${(e as Error).message.split("\n")[0]})`)
    }
  }
  await db.$client?.end?.()
  process.exit(0)
}
main()
