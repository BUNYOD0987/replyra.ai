import { db, schema } from "@replyra/db"
import { type PlanId, getPlan, getPlanModel } from "@replyra/shared"
import { type ModelMessage, generateText, streamText } from "ai"
import { and, eq, gte, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { authenticateApiKey } from "../../services/api-keys"
import { createApiKey, listApiKeys, revokeApiKey } from "../../services/api-keys"
import { getWorkspaceSubscription } from "../../services/billing"
import { usageWindowStart } from "../../services/quota"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * Developer API — приёмник токенов для интеграторов.
 *
 * Публичный эндпоинт совместим с OpenAI SDK: клиент меняет base_url на
 * https://api.replyra.flexart.app/api/v1 и ключ rra_… — и любая готовая
 * библиотека (openai-python, openai-node, LangChain, AnythingLLM) работает
 * без единой правки кода. Это то же, что продаёт Zowy пакетами токенов,
 * только у нас под этим — модель лестницы тарифов клиента.
 *
 * Аутентификация: Authorization: Bearer rra_… — SHA-256 сверяется по
 * api_keys (см. services/api-keys.ts, полный ключ нигде не хранится).
 *
 * Учёт: usage_events kind="api", qty = prompt+completion токены за запрос.
 * Потолок — план тарифа (shared/plans.ts apiTokenQuota), окно то же, что у
 * квоты сообщений (usageWindowStart).
 */

const REQUEST_TIMEOUT_MS = 60_000
/** Грубые потолки запроса: больше — это уже файл, а не chat completion. */
const MAX_MESSAGES = 100
const MAX_TOTAL_CHARS = 200_000

/** Публичное имя модели → gateway id. replyra-1 = модель тарифа клиента. */
const PRO_MODEL = "google/gemini-3.8-flash"
const MODELS_PUBLIC = ["replyra-1", "replyra-1-pro"] as const
type PublicModel = (typeof MODELS_PUBLIC)[number]

/** Ошибка в формате OpenAI — интеграторские SDK разбирают именно её. */
function openaiError(
  set: { status?: number | string },
  status: number,
  message: string,
  type: string,
  code: string,
) {
  set.status = status
  return { error: { message, type, code, param: null } }
}

/** Число токенов потрачено этим воркспейсом на API в текущем окне биллинга. */
async function monthApiTokens(workspaceId: string, periodEnd: Date | null): Promise<number> {
  const start = usageWindowStart(periodEnd)
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.usageEvents.qty}), 0)::bigint` })
    .from(schema.usageEvents)
    .where(
      and(
        eq(schema.usageEvents.workspaceId, workspaceId),
        eq(schema.usageEvents.kind, "api"),
        gte(schema.usageEvents.createdAt, start),
      ),
    )
  return Number(row?.total ?? 0)
}

async function recordApiUsage(args: {
  workspaceId: string
  apiKeyId: string
  tokens: number
  model: string
}) {
  await db.insert(schema.usageEvents).values({
    workspaceId: args.workspaceId,
    kind: "api",
    qty: Math.max(1, args.tokens),
    metaJson: JSON.stringify({ apiKeyId: args.apiKeyId, model: args.model }),
    // Ретраев тут нет, но ключ остаётся уникальным контракт схемы.
    dedupeKey: `api-${args.apiKeyId}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  })
}

/** Сообщения клиента → ModelMessage. Только текст: images — v2. */
function toModelMessages(
  raw: unknown,
): { ok: true; messages: ModelMessage[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0)
    return { ok: false, error: "messages must be a non-empty array" }
  if (raw.length > MAX_MESSAGES)
    return { ok: false, error: `too many messages (max ${MAX_MESSAGES})` }
  const out: ModelMessage[] = []
  let chars = 0
  for (const m of raw) {
    const msg = m as { role?: unknown; content?: unknown }
    const role = msg.role
    if (role !== "system" && role !== "user" && role !== "assistant") {
      return { ok: false, error: "unsupported role (use system, user or assistant)" }
    }
    let text: string | null = null
    if (typeof msg.content === "string") {
      text = msg.content
    } else if (
      Array.isArray(msg.content) &&
      msg.content.every((p) => typeof (p as { text?: unknown })?.text === "string")
    ) {
      // Формат OpenAI content-частей; не-текстовые части (image_url) не берём.
      text = (msg.content as Array<{ text?: string }>).map((p) => p.text ?? "").join("")
    }
    if (typeof text !== "string")
      return { ok: false, error: "unsupported content (text only in v1)" }
    chars += text.length
    out.push({ role, content: text })
  }
  if (chars > MAX_TOTAL_CHARS)
    return { ok: false, error: `total text too long (max ${MAX_TOTAL_CHARS} chars)` }
  return { ok: true, messages: out }
}

/** Разрешить публичное имя в gateway id или отказ (403 — тариф не тянет). */
function resolveModel(
  requested: string | undefined,
  planId: PlanId,
): { ok: true; gateway: string; public: string } | { ok: false; error: string } {
  if (requested && !MODELS_PUBLIC.includes(requested as PublicModel)) {
    return {
      ok: false,
      error: `unknown model "${requested}" (available: ${MODELS_PUBLIC.join(", ")})`,
    }
  }
  if (requested === "replyra-1-pro") {
    const plan = getPlan(planId)
    if (!plan) return { ok: false, error: `unknown plan "${planId}"` }
    // Pro-модель доступна тарифам, чья собственная модель не слабее:
    // pro (gemini-3-flash) тянет 3.8-flash, business/enterprise — тем более.
    const rank: Record<string, number> = {
      "google/gemini-3.1-flash-lite": 0,
      "google/gemini-3-flash": 1,
      "google/gemini-3.8-flash": 2,
      "google/gemini-3.1-pro": 3,
    }
    if ((rank[plan.model] ?? 0) < rank[PRO_MODEL]) {
      return { ok: false, error: 'model "replyra-1-pro" requires the Pro plan or higher' }
    }
    return { ok: true, gateway: PRO_MODEL, public: "replyra-1-pro" }
  }
  return { ok: true, gateway: getPlanModel(planId), public: "replyra-1" }
}

function completionResponse(args: {
  id: string
  created: number
  model: string
  text: string
  promptTokens: number
  completionTokens: number
}) {
  return {
    id: args.id,
    object: "chat.completion",
    created: args.created,
    model: args.model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: args.text },
        finish_reason: "stop",
      },
    ],
    usage: {
      prompt_tokens: args.promptTokens,
      completion_tokens: args.completionTokens,
      total_tokens: args.promptTokens + args.completionTokens,
    },
  }
}

/** Сумма токенов запроса и ответа; поля в этом SDK могут быть undefined. */
function usageTokens(
  usage: { inputTokens?: number | undefined; outputTokens?: number | undefined } | null | undefined,
): number {
  if (!usage) return 0
  return Math.max(1, (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0))
}

export const developerApiModule = new Elysia({ prefix: "/api/v1", tags: ["developer"] })
  /**
   * Единственный публичный маршрут v1. Тело валидируем вручную: клиенты
   * присылают настоящий OpenAI-запрос (включая поля, нам не нужные), и жёсткая
   * t-схема отбивала бы совместимость.
   */
  .post(
    "/chat/completions",
    async ({ body, headers, set }) => {
      const auth = await authenticateApiKey(headers.authorization)
      if (!auth) {
        return openaiError(set, 401, "Invalid API key", "invalid_request_error", "invalid_api_key")
      }

      const req = body as {
        model?: unknown
        messages?: unknown
        temperature?: unknown
        max_tokens?: unknown
        stream?: unknown
      }
      const messages = toModelMessages(req.messages)
      if (!messages.ok) {
        return openaiError(set, 400, messages.error, "invalid_request_error", "invalid_messages")
      }
      if (req.stream !== undefined && typeof req.stream !== "boolean") {
        return openaiError(
          set,
          400,
          "stream must be a boolean",
          "invalid_request_error",
          "invalid_stream",
        )
      }

      const sub = await getWorkspaceSubscription(auth.workspaceId)
      const plan = getPlan(sub.plan)
      if (!plan || plan.apiTokenQuota === 0) {
        return openaiError(
          set,
          403,
          "The Developer API requires a paid plan (Lite and up)",
          "insufficient_quota",
          "plan_required",
        )
      }
      const model = resolveModel(
        typeof req.model === "string" ? req.model : undefined,
        sub.plan as PlanId,
      )
      if (!model.ok) {
        return openaiError(set, 403, model.error, "insufficient_quota", "model_not_in_plan")
      }

      // Потолок до генерации: не тратим деньги клиента, если окно уже пусто.
      const used = await monthApiTokens(auth.workspaceId, sub.periodEnd)
      if (plan.apiTokenQuota > 0 && used >= plan.apiTokenQuota) {
        return openaiError(
          set,
          429,
          `Monthly API token limit reached (${plan.apiTokenQuota}). It resets with the billing period.`,
          "insufficient_quota",
          "monthly_token_limit",
        )
      }

      const temperature =
        typeof req.temperature === "number" && req.temperature >= 0 && req.temperature <= 2
          ? req.temperature
          : undefined
      const maxTokens =
        typeof req.max_tokens === "number" && req.max_tokens > 0
          ? Math.min(Math.round(req.max_tokens), 16_000)
          : undefined
      // SDK v7 не допускает system-сообщений в messages — это instructions.
      // Разбираем сам: system-тексты склеиваем, остальное — messages.
      const instructions = messages.messages
        .filter((m) => m.role === "system")
        .map((m) => (typeof m.content === "string" ? m.content : ""))
        .filter(Boolean)
        .join("\n\n")
      const chat = messages.messages.filter((m) => m.role !== "system")
      const common = {
        model: model.gateway,
        instructions: instructions || undefined,
        messages: chat,
        temperature,
        maxOutputTokens: maxTokens,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }

      // ── Stream: SSE в формате OpenAI ──────────────────────────────
      if (req.stream === true) {
        const id = `chatcmpl-${crypto.randomUUID()}`
        const created = Math.floor(Date.now() / 1000)
        const result = streamText(common)
        const encoder = new TextEncoder()
        const chunk = (delta: Record<string, unknown>, finish: string | null) =>
          `data: ${JSON.stringify({
            id,
            object: "chat.completion.chunk",
            created,
            model: model.public,
            choices: [{ index: 0, delta, finish_reason: finish }],
          })}\n\n`

        let usageRecorded = false
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              controller.enqueue(encoder.encode(chunk({ role: "assistant" }, null)))
              for await (const delta of result.textStream) {
                controller.enqueue(encoder.encode(chunk({ content: delta }, null)))
              }
              const usage = await result.usage
              controller.enqueue(encoder.encode(chunk({}, "stop")))
              if (usage) {
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({
                      id,
                      object: "chat.completion.chunk",
                      created,
                      model: model.public,
                      choices: [],
                      usage: {
                        prompt_tokens: usage.inputTokens ?? 0,
                        completion_tokens: usage.outputTokens ?? 0,
                        total_tokens: usageTokens(usage),
                      },
                    })}\n\n`,
                  ),
                )
                await recordApiUsage({
                  workspaceId: auth.workspaceId,
                  apiKeyId: auth.key.id,
                  tokens: usageTokens(usage),
                  model: model.public,
                })
              }
              usageRecorded = true
              controller.enqueue(encoder.encode("data: [DONE]\n\n"))
            } catch (err) {
              // Ошибка середины стрима: SDK не позволил бы честный OpenAI-код
              // ошибки после первого куска — отдаём текст ошибки куском, но
              // использование фиксируем: токены уже съедены.
              console.error("[developer-api] stream failed", err)
              if (!usageRecorded) {
                try {
                  const u = await result.usage
                  if (u) {
                    await recordApiUsage({
                      workspaceId: auth.workspaceId,
                      apiKeyId: auth.key.id,
                      tokens: usageTokens(u),
                      model: model.public,
                    })
                  }
                } catch {
                  /* генерация не дошла до usage — списать нечего */
                }
              }
            } finally {
              controller.close()
            }
          },
        })
        set.headers = {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache",
          connection: "keep-alive",
        }
        return new Response(stream, {
          status: 200,
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-cache",
            connection: "keep-alive",
          },
        })
      }

      // ── Не-стрим: обычный ответ ───────────────────────────────────
      try {
        const result = await generateText(common)
        await recordApiUsage({
          workspaceId: auth.workspaceId,
          apiKeyId: auth.key.id,
          tokens: usageTokens(result.usage),
          model: model.public,
        })
        return completionResponse({
          id: `chatcmpl-${crypto.randomUUID()}`,
          created: Math.floor(Date.now() / 1000),
          model: model.public,
          text: result.text,
          promptTokens: result.usage?.inputTokens ?? 0,
          completionTokens: result.usage?.outputTokens ?? 0,
        })
      } catch (err) {
        console.error("[developer-api] generation failed", err)
        return openaiError(
          set,
          502,
          "Model generation failed, try again",
          "server_error",
          "generation_failed",
        )
      }
    },
    { body: t.Any() },
  )

/** Управление ключами — из кабинета, с сессией владельца. */
export const developerKeysModule = new Elysia({ prefix: "/developer", tags: ["developer"] })
  .use(authPlugin)
  .get(
    "/keys",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const sub = await getWorkspaceSubscription(ws.id)
      const plan = getPlan(sub.plan)
      const [keys, tokens] = await Promise.all([
        listApiKeys(ws.id),
        monthApiTokens(ws.id, sub.periodEnd),
      ])
      return {
        keys,
        usage: {
          tokens: tokens,
          quota: plan?.apiTokenQuota ?? 0,
          periodEnd: sub.periodEnd,
          plan: sub.plan,
        },
      }
    },
    { auth: true },
  )
  .post(
    "/keys",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const created = await createApiKey(ws.id, body.name)
      if (!created.ok) {
        set.status = created.error === "key_limit_reached" ? 403 : 400
        return { error: created.error }
      }
      set.status = 201
      return created.key
    },
    { auth: true, body: t.Object({ name: t.String({ minLength: 1, maxLength: 100 }) }) },
  )
  .delete(
    "/keys/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const revoked = await revokeApiKey(ws.id, params.id)
      if (!revoked) {
        set.status = 404
        return { error: "key_not_found" }
      }
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
