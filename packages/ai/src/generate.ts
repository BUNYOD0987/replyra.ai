import { type ModelMessage, generateText } from "ai"
import { type AgentConfig, buildAgent, handedOffIn, orderCreatedIn } from "./agents"
import { BLOCKED_REPLY, hasProfanity } from "./conduct"
import { DEFAULT_MODEL, FALLBACK_MODEL } from "./models"
import { getStockLookup } from "./stock"
import { handOverConversation } from "./tools/request-human"
import { agentWebhookTools } from "./tools/webhook"

/**
 * How long one reply may take before the channel gives up on it.
 *
 * There was no deadline at all. The inbound worker runs four jobs at a time,
 * BullMQ renews a job's lock while its promise is pending, and a hung gateway
 * connection therefore never times out and never gets redelivered — four stuck
 * calls silently froze the whole Telegram channel for every tenant, with no
 * failure anywhere to notice. 90s is far above a normal reply (a few seconds)
 * and far below "forever".
 */
const REPLY_TIMEOUT_MS = 90_000

/** Non-streaming agent reply — used by background channels (e.g. Telegram). */
export async function generateAgentReply(
  cfg: AgentConfig,
  messages: ModelMessage[],
): Promise<{
  text: string
  usage: { inputTokens: number; outputTokens: number }
  /** Агент передал диалог человеку (requestHuman) — канал будит владельца. */
  handedOff: boolean
  /** Ответ модели не прошёл последнюю проверку (мат) и заменён нейтральной
   *  фразой, а диалог передан человеку — `handedOff` при этом тоже поднят. */
  blocked: boolean
  /** Агент сохранил заказ (createOrder) — канал оповещает владельца. */
  orderId: string | null
}> {
  // Склад подключается здесь, а не в каждом канале: воркеры Telegram, Instagram,
  // WhatsApp и сценарии получают его разом. Сбой чтения подключения не должен
  // стоить клиенту ответа — отвечаем без склада.
  const stockLookup =
    cfg.stockLookup === undefined
      ? await getStockLookup(cfg.workspaceId).catch(() => null)
      : cfg.stockLookup
  // Пользовательские инструменты-вебхуки — той же дорогой: читаем здесь,
  // чтобы каждый фоновый канал не ходил в базу за списком.
  const webhookTools =
    cfg.webhookTools === undefined
      ? await agentWebhookTools(cfg.workspaceId, cfg.agentId)
      : (cfg.webhookTools ?? undefined)
  const run = (model: string | null | undefined) =>
    buildAgent({ ...cfg, stockLookup, webhookTools, model }).generate({
      messages,
      abortSignal: AbortSignal.timeout(REPLY_TIMEOUT_MS),
    })

  let result: Awaited<ReturnType<typeof run>>
  try {
    result = await run(cfg.model)
  } catch (e) {
    // FALLBACK_MODEL existed, was exported, and was used by nothing — so a
    // single bad model or a provider incident took the whole product down.
    // Retry once on a different provider before failing the customer.
    if (cfg.model === FALLBACK_MODEL) throw e
    console.warn(
      "[ai] primary model failed, retrying on fallback:",
      e instanceof Error ? e.name : "unknown",
    )
    result = await run(FALLBACK_MODEL)
  }

  // Правила поведения в промпте — просьба; это — проверка, которую не
  // уговорить. Текст отбрасывается целиком: вырезать слово из середины значило
  // бы отправить клиенту фразу, которую никто не писал и не читал.
  const blocked = hasProfanity(result.text)
  // Отброшенный ответ — признак того, что разговор пошёл не туда: дальше в
  // этом чате отвечает человек. Сигнал каналу тот же, что после requestHuman
  // (handedOff), поэтому владельца будит уже существующий код каждого канала.
  let parked = false
  if (blocked) {
    console.warn("[ai] ответ отброшен проверкой перед отправкой (мат)")
    if (cfg.conversationId) {
      parked = await handOverConversation(cfg.workspaceId, cfg.conversationId)
        .then(() => true)
        .catch(() => {
          console.error("[ai] не удалось передать диалог человеку после отброшенного ответа")
          return false
        })
    }
  }

  return {
    text: blocked ? BLOCKED_REPLY : result.text,
    usage: {
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
    },
    handedOff: handedOffIn(result.steps) || parked,
    blocked,
    orderId: orderCreatedIn(result.steps),
  }
}

/**
 * Single grounded completion — no tool loop, no agent config. Used by the
 * public landing demo where the retrieval context is assembled by the caller
 * and the output must be hard-capped (public endpoint = someone else pays for
 * every token).
 */
export async function generateGroundedAnswer(args: {
  model?: string | null
  system: string
  prompt: string
  maxOutputTokens?: number
  temperature?: number
}): Promise<string> {
  const result = await generateText({
    model: args.model ?? DEFAULT_MODEL,
    system: args.system,
    prompt: args.prompt,
    maxOutputTokens: args.maxOutputTokens ?? 300,
    temperature: args.temperature ?? 0.3,
  })
  return result.text
}
