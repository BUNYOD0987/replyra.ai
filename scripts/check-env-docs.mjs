// Проверка, что .env.example не разошёлся с кодом: каждая переменная, которую
// читает код, должна быть в файле — хотя бы комментарием с примером.
// Падает с exit 1, если код читает недокументированную переменную или если в
// файле объявлена переменная, которую не читает никто.
// Запуск: node scripts/check-env-docs.mjs (есть в CI рядом с паритетом локалей).
//
// Зачем: файл разошёлся ровно так, как это происходит незаметно — 29 ключей
// против 54 в коде. Свежая фича (вход через Instagram) требовала
// INSTAGRAM_APP_ID/INSTAGRAM_APP_SECRET, о которых не знал ни один файл, кроме
// исходника; новый человек поднимал стенд и молча получал выключенный флоу.
// Правка руками лечит симптом, эта проверка — причину.
import { readFileSync, readdirSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const ENV_FILE = join(ROOT, ".env.example")

/**
 * Переменные, которые ставит не человек, а платформа. Документировать их в
 * шаблоне нечего: без Vercel или Next они не появятся, а с ними — появятся сами.
 */
const FROM_PLATFORM = new Set([
  "NODE_ENV",
  "NEXT_RUNTIME",
  "NEXT_PHASE",
  "CI",
  "TZ",
  "HOSTNAME",
  "VERCEL",
  "VERCEL_ENV",
  "VERCEL_URL",
  "VERCEL_REGION",
  "VERCEL_GIT_COMMIT_SHA",
  "VERCEL_PROJECT_PRODUCTION_URL",
])

/**
 * Переменные в файле, которые код осознанно ещё не читает. Каждая — с причиной:
 * иначе список превращается в свалку и перестаёт что-либо значить.
 */
const RESERVED = new Map([
  [
    "AI_GATEWAY_API_KEY",
    "пакет ai читает его сам (модели вида «google/gemini-…» идут через шлюз), в коде имени нет; ещё его проверяет preflight в deploy.sh",
  ],
  [
    "NEXT_PUBLIC_VAPI_PUBLIC_KEY",
    "ключ браузерного SDK голоса; канал за флагом NEXT_PUBLIC_VOICE_READY, SDK не написан",
  ],
])

const IGNORED_DIRS = new Set(["node_modules", ".next", "dist", ".turbo", "tests", "coverage"])
const CODE_EXT = /\.(ts|tsx|mjs|js)$/
const IS_TEST = /\.(test|spec)\./

/** Исходники, которые поедут на прод: apps/* и packages/*, без тестов. */
function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || IGNORED_DIRS.has(entry.name)) continue
    const p = join(dir, entry.name)
    if (entry.isDirectory()) walk(p, out)
    else if (CODE_EXT.test(entry.name) && !IS_TEST.test(entry.name)) out.push(p)
  }
  return out
}

const files = [...walk(join(ROOT, "apps")), ...walk(join(ROOT, "packages"))]

/** Что код реально читает — с файлами, чтобы в ошибке было куда идти. */
const used = new Map()
for (const file of files) {
  const code = readFileSync(file, "utf8")
  for (const m of code.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) {
    const name = m[1]
    if (!used.has(name)) used.set(name, new Set())
    used.get(name).add(relative(ROOT, file))
  }
}

const envText = readFileSync(ENV_FILE, "utf8")
/** Объявленные ключи — только настоящие `KEY=`, без закомментированных. */
const declaredActive = new Set([...envText.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]))

let failed = false

// 1. Код читает то, чего нет в шаблоне.
const undocumented = [...used.keys()].filter((n) => !FROM_PLATFORM.has(n) && !envText.includes(n))
if (undocumented.length > 0) {
  failed = true
  console.error(`✗ .env.example не знает про ${undocumented.length} переменных из кода:`)
  for (const name of undocumented.sort()) {
    console.error(`    ${name} — читает ${[...used.get(name)].join(", ")}`)
  }
  console.error("  Добавь их в .env.example: строка или комментарий с примером — уже достаточно.")
}

// 2. В шаблоне объявлено то, чего не читает никто.
const unused = [...declaredActive].filter((n) => !used.has(n) && !RESERVED.has(n))
if (unused.length > 0) {
  failed = true
  console.error(`✗ .env.example объявляет ${unused.length} переменных, которых нет в коде:`)
  for (const name of unused.sort()) console.error(`    ${name}`)
  console.error(
    "  Либо опечатка в имени, либо мёртвый ключ. Мёртвый — закомментируй с пояснением\n" +
      "  или внеси в RESERVED этого скрипта вместе с причиной, почему он остаётся.",
  )
}

if (failed) process.exit(1)
console.log(
  `✓ .env.example сходится с кодом: ${used.size} переменных, ` +
    `${declaredActive.size} объявлено, ${RESERVED.size} отложено осознанно`,
)
