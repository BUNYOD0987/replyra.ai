// Проверка паритета ключей локалей: ru = uz = en (Д5#3, чеклист §6).
// Падает с exit 1, если в какой-то локали не хватает ключей или есть лишние.
// Запуск: node scripts/check-i18n-parity.mjs (есть в CI перед build).
import { readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const MESSAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "../apps/web/messages")
const LOCALES = ["ru", "uz", "en"]

function flatten(obj, prefix = "", out = new Set()) {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v !== null && typeof v === "object") flatten(v, path, out)
    else out.add(path)
  }
  return out
}

const rawByLocale = new Map(
  LOCALES.map((loc) => [loc, JSON.parse(readFileSync(join(MESSAGES_DIR, `${loc}.json`), "utf8"))]),
)
const keysByLocale = new Map(LOCALES.map((loc) => [loc, flatten(rawByLocale.get(loc))]))

/**
 * Угловые скобки в тексте сообщения.
 *
 * next-intl разбирает `<...>` как разметку. Непарный тег — не «странно
 * выглядящий текст», а ошибка ICU: сообщение не рендерится вовсе, и на
 * странице вместо него появляется сам ключ. Так «Вставьте перед </body>»
 * превращалось в «connect.widget.snippetLabel» на странице «Интеграции» —
 * первое, что видит владелец, ставящий чат себе на сайт.
 *
 * В проекте rich-text-разметка в сообщениях не используется, поэтому правило
 * простое: угловых скобок с буквой или слэшем быть не должно.
 */
function markupOffenders(obj) {
  const out = []
  const walk = (value, path) => {
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k)
    } else if (typeof value === "string" && /<\/?[a-zA-Z]/.test(value)) {
      out.push({ path, value })
    }
  }
  walk(obj, "")
  return out
}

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

for (const loc of LOCALES) {
  const offenders = markupOffenders(rawByLocale.get(loc))
  if (offenders.length > 0) {
    failed = true
    console.error(`✗ ${loc}.json: угловые скобки ломают разбор ICU (next-intl покажет сам ключ):`)
    for (const o of offenders) console.error(`    ${o.path} — ${o.value.slice(0, 60)}`)
  }
}

/**
 * Разделы словаря, которые читают клиентские компоненты, обязаны быть в
 * списке, уходящем в браузер (apps/web/src/i18n/client-messages.ts). Иначе
 * компонент на странице покажет сам ключ вместо текста — а тесты этого не
 * заметят, потому что на сервере словарь полный.
 */
const SRC = join(MESSAGES_DIR, "../src")
const listsFile = readFileSync(join(SRC, "i18n/client-messages.ts"), "utf8")
const readList = (name) =>
  new Set(
    [
      ...(listsFile.match(new RegExp(`${name} = \\[([^\\]]*)\\]`))?.[1] ?? "").matchAll(
        /"([\w]+)"/g,
      ),
    ].map((m) => m[1]),
  )
const LISTS = {
  public: readList("PUBLIC_CLIENT_NAMESPACES"),
  app: readList("APP_CLIENT_NAMESPACES"),
}
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []
  })
for (const file of walk(SRC)) {
  const code = readFileSync(file, "utf8")
  if (!/^\s*["']use client["']/.test(code)) continue
  const rel = file.slice(SRC.length + 1)
  const group = rel.startsWith("components/app/") || rel.includes("(app)") ? "app" : "public"
  // Общие компоненты (layout, ui, chat, error.tsx) бывают и там и там.
  const groups =
    rel.startsWith("components/landing/") || rel.startsWith("components/auth/") || group === "app"
      ? [group]
      : ["public", "app"]
  for (const m of code.matchAll(/useTranslations\(\s*["']([\w.]+)["']/g)) {
    const ns = m[1].split(".")[0]
    for (const g of groups) {
      if (!LISTS[g].has(ns)) {
        failed = true
        console.error(
          `✗ ${rel}: раздел «${ns}» не уходит в браузер (${g}) — добавь его в i18n/client-messages.ts`,
        )
      }
    }
  }
}

if (failed) process.exit(1)
console.log(`✓ Паритет локалей ok: ${LOCALES.join(" = ")} (${union.size} ключей)`)
