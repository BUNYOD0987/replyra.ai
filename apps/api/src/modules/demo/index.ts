import { generateGroundedAnswer, retrieveChunks } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { inArray } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { createDailyLimiter } from "../../lib/daily-limiter"

/**
 * Public, unauthenticated RAG demo for the landing hero: "ask the agent a
 * question, watch it answer from a real document". This is the moat made
 * visible, so it must be impossible to turn into a bill bomb:
 *
 *  - only whitelisted questions (no free text — nothing to inject, and the
 *    cache hit rate is ~100%)
 *  - per-IP daily budget + global daily generation cap
 *  - answers cached 1h per question
 *  - single grounded completion with a hard maxOutputTokens — no tool loop
 *
 * Requires DEMO_WORKSPACE_ID (seeded by scripts/seed-demo.ts). Without it the
 * endpoint reports the demo as disabled instead of failing requests.
 */

/** Question ids are stable API surface for the landing; texts are the actual
 * queries — deliberately mixed UZ/RU/EN to demo the multilingual moat. */
const QUESTIONS: Record<string, string> = {
  hours: "Ish vaqtingiz qanday? Yakshanba kuni ishlaysizmi?",
  delivery: "Сколько стоит доставка по Ташкенту и как быстро привезёте?",
  price: "Sizda eng arzon ko‘ylak qancha turadi?",
  returns: "Можно ли вернуть или обменять товар, если не подойдёт?",
}

const limiter = createDailyLimiter({ perKey: 10, global: 200 })
const cache = new Map<string, { text: string; sources: string[]; at: number }>()
const CACHE_TTL_MS = 60 * 60 * 1000

/**
 * The per-IP key for the demo limiter.
 *
 * Takes the RIGHTMOST X-Forwarded-For entry, not the leftmost. The header is a
 * chain that each proxy appends to, so the left end is whatever the client
 * typed — a fresh fake IP per request defeated the 10/day limit entirely. The
 * right end is what our own edge observed, which the client cannot forge.
 *
 * TRUSTED_PROXY_HOPS accounts for proxies we control in front of the API
 * (Cloudflare, a load balancer): each one appends an entry, so the address we
 * want sits that many places from the end.
 */
const TRUSTED_PROXY_HOPS = Number(process.env.TRUSTED_PROXY_HOPS ?? 0)

function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for")
  if (fwd) {
    const chain = fwd
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)
    const ip = chain[chain.length - 1 - TRUSTED_PROXY_HOPS]
    if (ip) return ip
  }
  return request.headers.get("x-real-ip") ?? "unknown"
}

export const demoModule = new Elysia({ prefix: "/demo" })
  .get(
    "/questions",
    () => ({
      enabled: Boolean(process.env.DEMO_WORKSPACE_ID),
      questions: Object.entries(QUESTIONS).map(([id, text]) => ({ id, text })),
    }),
    { detail: { summary: "Landing demo: available questions", tags: ["demo"] } },
  )
  .post(
    "/ask",
    async ({ body, request, set }) => {
      const workspaceId = process.env.DEMO_WORKSPACE_ID
      if (!workspaceId) {
        set.status = 503
        return { error: "demo_disabled" as const }
      }

      const question = QUESTIONS[body.q]
      if (!question) {
        set.status = 400
        return { error: "unknown_question" as const }
      }

      if (!limiter.allowKey(clientIp(request))) {
        set.status = 429
        return { error: "rate_limited" as const }
      }

      const hit = cache.get(body.q)
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return { text: hit.text, sources: hit.sources }
      }

      // Only an actual generation spends the global daily budget.
      if (!limiter.allowGlobal()) {
        set.status = 429
        return { error: "demo_busy" as const }
      }

      const chunks = await retrieveChunks({ workspaceId, query: question, topK: 4 })
      if (chunks.length === 0) {
        set.status = 503
        return { error: "demo_empty" as const }
      }

      const sourceIds = [...new Set(chunks.map((c) => c.sourceId))]
      const sourceRows = await db
        .select({ id: schema.knowledgeSources.id, name: schema.knowledgeSources.name })
        .from(schema.knowledgeSources)
        .where(inArray(schema.knowledgeSources.id, sourceIds))
      const sources = sourceRows.map((s) => s.name)

      const text = await generateGroundedAnswer({
        system: `Ты — Replyra, агент магазина «Barakat» в Ташкенте. Отвечай на языке вопроса (узбекский — латиницей). Отвечай ТОЛЬКО по контексту ниже, коротко, 1–3 предложения, дружелюбно и без выдумок. Если в контексте нет ответа — скажи, что уточнишь у менеджера.

КОНТЕКСТ:
${chunks.map((c) => c.content).join("\n---\n")}`,
        prompt: question,
        maxOutputTokens: 220,
      })

      cache.set(body.q, { text, sources, at: Date.now() })
      return { text, sources }
    },
    {
      body: t.Object({ q: t.String({ maxLength: 32 }) }),
      detail: { summary: "Landing demo: grounded answer from the demo KB", tags: ["demo"] },
    },
  )
