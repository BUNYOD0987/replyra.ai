// Relative imports, not "@replyra/*": the repo root is not a workspace member,
// so a script run from here cannot resolve workspace package names.
import { FALLBACK_MODEL } from "../packages/ai/src/models"
import { PLANS } from "../packages/shared/src/plans"

/**
 * Preflight: every model id a plan can run on must actually resolve on the AI
 * Gateway.
 *
 * Why this exists: `pro` shipped pointing at "google/gemini-3.1-flash", an id
 * the gateway answers 404 for. Nothing caught it — types are strings, the
 * channels have a fallback that hid the failure behind a silent downgrade to
 * openai/gpt-4o-mini, and /chat has no fallback at all, so the customer paying
 * the most for a model got the cheapest one or an error. A model id is a
 * production config value; it deserves the same preflight as a migration.
 *
 * Usage:
 *   AI_GATEWAY_API_KEY=... bun run scripts/check-plan-models.ts
 *
 * deploy/deploy.sh runs it before building. Without a key it warns and exits
 * 0 — an operator on a machine with no key should not be blocked from
 * deploying, but must see that the check did not run.
 */

// Кавычки снимаем здесь тоже, а не только в deploy.sh: значение приходит из
// env-файла, где «KEY="vck_…"» — совершенно нормальная запись, и с кавычками
// внутри заголовка Authorization шлюз отвечает 401. Первый же запуск на
// реальном .env.deploy на этом и споткнулся.
const KEY = (process.env.AI_GATEWAY_API_KEY ?? "").trim().replace(/^["']|["']$/g, "")
if (!KEY) {
  console.warn("⚠️  AI_GATEWAY_API_KEY не задан — проверка моделей ПРОПУЩЕНА")
  process.exit(0)
}

/** Запрос к шлюзу с одинаковой формой для всех проверок. */
async function ask(model: string): Promise<{ status: number; ok: boolean; detail?: string }> {
  const res = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    // 16 — минимум шлюза для моделей OpenAI; меньше даёт 400, который выглядит
    // провалом, но ничего не сообщает про сам id.
    body: JSON.stringify({ model, messages: [{ role: "user", content: "ping" }], max_tokens: 16 }),
  })
  const detail = res.ok
    ? undefined
    : ((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message
  return { status: res.status, ok: res.ok, detail }
}

// One request per unique id: /v1/models does not list aliases the gateway still
// serves (google/gemini-3.1-pro answers 200 but is absent from the listing), so
// membership in that list would fail plans that in fact work.
const ids = [...new Set([...Object.values(PLANS).map((p) => p.model), FALLBACK_MODEL])]

// Сначала одна проверка ключа, и только потом перебор id.
//
// 401 — это НЕ «модели нет», и печатать пять строк «❌ модель не резолвится»
// на проблему с авторизацией значит врать про причину: ровно так первый
// прогон обвинил пять исправных id, когда ключ приехал в кавычках. Разница
// принципиальная — 404 чинится правкой plans.ts, 401 чинится ключом.
const auth = await ask(FALLBACK_MODEL)
if (auth.status === 401 || auth.status === 403) {
  console.error(`❌ AI Gateway не принял ключ (HTTP ${auth.status})`)
  console.error("   Проверка моделей НЕ ВЫПОЛНЕНА — про сами id это ничего не говорит.")
  console.error("   Либо ключ невалиден (тогда прод не сможет отвечать вообще),")
  console.error("   либо испорчен при чтении: кавычки или пробелы вокруг значения.")
  process.exit(1)
}

const results = await Promise.all(
  ids.map(async (model) => ({ model, ...(model === FALLBACK_MODEL ? auth : await ask(model)) })),
)

for (const r of results) {
  const plans = Object.values(PLANS)
    .filter((p) => p.model === r.model)
    .map((p) => p.id)
  const who = plans.length ? plans.join(", ") : "fallback"
  console.log(
    `${r.ok ? "✅" : "❌"} ${r.model}  [${who}]  ${r.status}${r.detail ? ` — ${r.detail}` : ""}`,
  )
}

const broken = results.filter((r) => !r.ok)
if (broken.length > 0) {
  console.error(`\n❌ ${broken.length} модель(и) не резолвится на AI Gateway — деплой остановлен`)
  process.exit(1)
}
console.log("\n✅ Все модели тарифов резолвятся")
