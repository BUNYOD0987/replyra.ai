// Проверка паритета ключей локалей: ru = uz = en (Д5#3, чеклист §6).
// Падает с exit 1, если в какой-то локали не хватает ключей или есть лишние.
// Запуск: node scripts/check-i18n-parity.mjs (есть в CI перед build).
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const MESSAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "../apps/web/messages")
const LOCALES = ["ru", "uz", "en"]

function flatten(obj, prefix = "", out = new Set()) {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v !== null && typeof v === "object" && !Array.isArray(v)) flatten(v, path, out)
    else out.add(path)
  }
  return out
}

const keysByLocale = new Map(
  LOCALES.map((loc) => [
    loc,
    flatten(JSON.parse(readFileSync(join(MESSAGES_DIR, `${loc}.json`), "utf8"))),
  ]),
)

const union = new Set(LOCALES.flatMap((loc) => [...keysByLocale.get(loc)]))
let failed = false

for (const loc of LOCALES) {
  const keys = keysByLocale.get(loc)
  const missing = [...union].filter((k) => !keys.has(k)).sort()
  if (missing.length > 0) {
    failed = true
    console.error(`✗ ${loc}.json: не хватает ${missing.length} ключей:`)
    for (const k of missing) console.error(`    ${k}`)
  }
}

if (failed) process.exit(1)
console.log(`✓ Паритет локалей ok: ${LOCALES.join(" = ")} (${union.size} ключей)`)
