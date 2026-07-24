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

const KEY = process.env.AI_GATEWAY_API_KEY
if (!KEY) {
  console.warn("⚠️  AI_GATEWAY_API_KEY не задан — проверка моделей ПРОПУЩЕНА")
  process.exit(0)
}

// One request per unique id: /v1/models does not list aliases the gateway still
// serves (google/gemini-3.1-pro answers 200 but is absent from the listing), so
// membership in that list would fail plans that in fact work.
const ids = [...new Set([...Object.values(PLANS).map((p) => p.model), FALLBACK_MODEL])]

const results = await Promise.all(
  ids.map(async (model) => {
    const res = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      // 16 is the gateway's minimum for OpenAI models; anything lower is a 400
      // that looks like a failure but says nothing about the id.
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 16,
      }),
    })
    const detail = res.ok
      ? ""
      : ((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message
    return { model, ok: res.ok, status: res.status, detail }
  }),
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
