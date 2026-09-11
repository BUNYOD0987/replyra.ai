import { generateGroundedAnswer, retrieveChunks } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { and, eq, inArray } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { createDailyLimiter } from "../../lib/daily-limiter"
import { buildSnippets, createAnswerCache } from "./answer"
import { DEMO_QUESTIONS, buildDemoSystemPrompt, demoQuestionsFor } from "./prompt"

/**
 * Public, unauthenticated RAG demo for the landing hero: "ask the agent a
 * question, watch it answer from a real document". This is the moat made
 * visible, so it must be impossible to turn into a bill bomb:
 *
 *  - only whitelisted questions (no free text — nothing to inject, and the
 *    cache hit rate is ~100%)
 *  - per-IP daily budget + global daily generation cap
 *  - answers cached 1h per question; a cache hit spends neither AI nor the
 *    per-IP budget (the landing auto-asks the first question on every visit)
 *  - single grounded completion with a hard maxOutputTokens — no tool loop
 *
 * Requires DEMO_WORKSPACE_ID (seeded by scripts/seed-demo.ts). Without it the
 * endpoint reports the demo as disabled instead of failing requests.
 */

const limiter = createDailyLimiter({ perKey: 10, global: 200 })
const CACHE_TTL_MS = 60 * 60 * 1000
const cache = createAnswerCache(CACHE_TTL_MS)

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

/**
 * Готово ли демо отвечать: переменная задана И в этом воркспейсе есть хотя бы
 * один источник знаний в статусе ready.
 *
 * Кэш на минуту, потому что этот ответ дёргает КАЖДЫЙ посетитель лендинга, а
 * меняется он раз в жизни (после прогона scripts/seed-demo.ts). Без кэша это
 * запрос в БД на каждый заход на главную.
 */
let readyCache: { value: boolean; at: number } | null = null
const READY_TTL_MS = 60_000

async function isDemoReady(): Promise<boolean> {
  const workspaceId = process.env.DEMO_WORKSPACE_ID
  if (!workspaceId) return false
  if (readyCache && Date.now() - readyCache.at < READY_TTL_MS) return readyCache.value
  const rows = await db
    .select({ id: schema.knowledgeSources.id })
    .from(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.workspaceId, workspaceId),
        eq(schema.knowledgeSources.status, "ready"),
      ),
    )
    .limit(1)
  const value = rows.length > 0
  readyCache = { value, at: Date.now() }
  return value
}

function clientIp(request: Request): string {
  // Сначала x-vercel-forwarded-for: его ставит сам Vercel, и через прокси его
  // не подделать. Без этого в боевой топологии (браузер → rewrite Vercel →
  // Caddy → api) в правом элементе X-Forwarded-For оказывался egress-адрес
  // Vercel, один и тот же для ВСЕХ посетителей: лимит «10 вопросов в сутки на
  // человека» превращался в «10 вопросов в сутки на весь мир», и демо на
  // лендинге умирало после десятого любопытного.
  const vercel = request.headers.get("x-vercel-forwarded-for")
  if (vercel) {
    const first = vercel.split(",")[0]?.trim()
    if (first) return first
  }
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
    async ({ query }) => ({
      // `enabled` означает «демо реально ответит», а не «переменная задана».
      // Раньше здесь был только Boolean(DEMO_WORKSPACE_ID) — и в проде,
      // где переменная есть, а база знаний после переезда с Neon уехала
      // пустой, лендинг показывал чипы «спросите сами», /demo/ask отвечал
      // 503 demo_empty, а пользователь видел молчание и подставной
      // скриптовый диалог. Флаг обязан знать про засеянные источники.
      enabled: await isDemoReady(),
      // Порядок зависит от локали страницы: на /en первыми идут английские
      // вопросы. Раньше ответ был одинаковым для всех, и англоязычный
      // посетитель видел только узбекские и русские — при том что английский
      // заявлен одним из трёх языков продукта.
      questions: demoQuestionsFor(query.locale ?? "uz"),
    }),
    {
      query: t.Object({ locale: t.Optional(t.String()) }),
      detail: { summary: "Landing demo: available questions", tags: ["demo"] },
    },
  )
  .post(
    "/ask",
    async ({ body, request, set }) => {
      const workspaceId = process.env.DEMO_WORKSPACE_ID
      if (!workspaceId) {
        set.status = 503
        return { error: "demo_disabled" as const }
      }

      const question = DEMO_QUESTIONS[body.q]
      if (!question) {
        set.status = 400
        return { error: "unknown_question" as const }
      }

      // Ответ из кэша не тратит ни ИИ, ни лимит посетителя: демо само
      // спрашивает первый вопрос при загрузке главной, и без этого каждое
      // открытие страницы съедало бы одну из 10 попыток в сутки.
      const hit = cache.get(body.q)
      if (hit) return hit

      if (!limiter.allowKey(clientIp(request))) {
        set.status = 429
        return { error: "rate_limited" as const }
      }

      // Only an actual generation spends the global daily budget.
      if (!limiter.allowGlobal()) {
        set.status = 429
        return { error: "demo_busy" as const }
      }

      const chunks = await retrieveChunks({ workspaceId, query: question.text, topK: 4 })
      if (chunks.length === 0) {
        set.status = 503
        return { error: "demo_empty" as const }
      }

      const sourceIds = [...new Set(chunks.map((c) => c.sourceId))]
      const sourceRows = await db
        .select({ id: schema.knowledgeSources.id, name: schema.knowledgeSources.name })
        .from(schema.knowledgeSources)
        .where(inArray(schema.knowledgeSources.id, sourceIds))
      // Источники — в порядке релевантности чанков, а не в порядке строк БД.
      const names = new Map(sourceRows.map((s) => [s.id, s.name]))
      const sources = sourceIds.flatMap((id) => names.get(id) ?? [])
      const snippets = buildSnippets(chunks, names, question.text)

      const text = await generateGroundedAnswer({
        system: buildDemoSystemPrompt(question.lang, chunks.map((c) => c.content).join("\n---\n")),
        prompt: question.text,
        maxOutputTokens: 220,
      })

      const answer = { text, sources, snippets }
      cache.set(body.q, answer)
      return answer
    },
    {
      body: t.Object({ q: t.String({ maxLength: 32 }) }),
      detail: { summary: "Landing demo: grounded answer from the demo KB", tags: ["demo"] },
    },
  )
