import { type InferAgentUIMessage, ToolLoopAgent, isStepCount } from "ai"
import { CONDUCT_RULE } from "./conduct"
import { recordGapIfUnanswered } from "./knowledge-gaps"
import { modelCallSettings } from "./models"
import { buildTools } from "./tools"
import { STOCK_RULE, type StockLookup } from "./tools/check-stock"
import { ORDER_RULE } from "./tools/create-order"
import { HANDOFF_RULE } from "./tools/request-human"
import { TAG_RULE } from "./tools/tag-conversation"
import type { WebhookToolDef } from "./tools/webhook"

export type AgentConfig = {
  /** Gateway model id, e.g. "google/gemini-3.1-flash-lite". */
  model?: string | null
  systemPrompt: string
  /** 0..1 sampling temperature (DB stores 0..100 int; caller divides). */
  temperature?: number
  workspaceId: string
  agentId: string
  ragEnabled: boolean
  /** Выжимка из базы знаний, найденная ДО обращения к модели. Слабые модели
   *  не зовут searchKnowledge сами — см. knowledge-context.ts. */
  knowledgeContext?: string | null
  /** Диалог, в котором отвечает агент. Есть — агент умеет передать его
   *  человеку (requestHuman), нет — и обещать передачу ему нечем. */
  conversationId?: string | null
  /** Канал диалога (widget, telegram, …): что сказать клиенту после передачи. */
  channel?: string
  /**
   * Поиск в складской системе воркспейса (BILLZ). Каналы его не собирают сами:
   * generateAgentReply подставляет его по воркспейсу, потоковые каналы берут
   * через getStockLookup. null — склад не подключён.
   */
  stockLookup?: StockLookup | null
  /** Пользовательские HTTP-инструменты агента. Фоновые каналы получают их
   *  сами (как stockLookup), потоковые подставляют через agentWebhookTools.
   *  undefined — ещё не читали; null/[] — инструментов нет. */
  webhookTools?: WebhookToolDef[] | null
  /** Вопрос клиента в этом ходе. Если агент ответил «уточню у коллеги», вопрос
   *  попадает в «О чём спрашивают, а ответа нет» — см. admitsNoAnswer. */
  question?: string
}

/**
 * Правило вывода для КАЖДОГО канала.
 *
 * Ответ агента попадает в обычный текстовый пузырь: и в виджете на сайте, и в
 * Telegram (мы шлём без parse_mode), и в переписке в кабинете. Модель же по
 * привычке размечает списки и выделения, и покупатель видел буквально
 * «*   **Атлас:** 85 000 сум» — служебные звёздочки посреди прайса. Правило
 * добавляется к промпту владельца, а не заменяет его.
 */
const PLAIN_TEXT_RULE =
  "FORMATTING: reply in plain text only. No Markdown: no **bold**, no *italics*, " +
  "no `code`, no # headings, no |tables|. For a list, write each item on its own " +
  "line starting with «— ». The chat shows raw characters, so any markup reaches " +
  "the customer as clutter."

/**
 * Полные инструкции одного ответа: промпт владельца плюс всё, что добавляется
 * к нему всегда. Единая точка сборки для всех каналов — потоковых и фоновых.
 */
export function agentInstructions(
  cfg: Pick<AgentConfig, "systemPrompt" | "knowledgeContext">,
  opts: { canHandOff: boolean; canTakeOrders?: boolean; canCheckStock?: boolean; canTag?: boolean },
): string {
  return [
    cfg.systemPrompt,
    CONDUCT_RULE,
    PLAIN_TEXT_RULE,
    // Правило передачи — только вместе с инструментом: без него модель обещала
    // бы клиенту человека, которого позвать нечем.
    opts.canHandOff ? HANDOFF_RULE : null,
    // То же с заказом: без инструмента модель «оформляла» бы заказы словами.
    opts.canTakeOrders ? ORDER_RULE : null,
    opts.canCheckStock ? STOCK_RULE : null,
    // Теги: правило идёт вместе с инструментом — без него модель выдумывала бы
    // метки, которые некуда записать.
    opts.canTag ? TAG_RULE : null,
    cfg.knowledgeContext || null,
  ]
    .filter(Boolean)
    .join("\n\n")
}

/**
 * Build a ToolLoopAgent from a stored agent config. The model runs through the
 * Vercel AI Gateway (plain `provider/model` string). Loops at most 8 steps so
 * a runaway tool cycle can't stream forever.
 */
export function buildAgent(cfg: AgentConfig) {
  const tools = buildTools({
    workspaceId: cfg.workspaceId,
    ragEnabled: cfg.ragEnabled,
    conversationId: cfg.conversationId,
    channel: cfg.channel,
    stockLookup: cfg.stockLookup,
  })
  const instructions = agentInstructions(cfg, {
    canHandOff: Boolean(tools.requestHuman),
    canTakeOrders: Boolean(tools.createOrder),
    canCheckStock: Boolean(tools.checkStock),
    canTag: Boolean(tools.tagConversation),
  })
  const question = cfg.question
  return new ToolLoopAgent({
    // Модель вместе с её настройкой «размышлений» — см. modelCallSettings.
    ...modelCallSettings(cfg.model),
    instructions,
    temperature: cfg.temperature,
    tools,
    stopWhen: isStepCount(8),
    // Один хук на все каналы: и потоковые (сайт, песочница), и фоновые
    // (мессенджеры, сценарии). Иначе запись пробела пришлось бы повторять в
    // каждом из шести мест, где зовут модель.
    onEnd: question
      ? async ({ steps }) => {
          // Ход, в котором диалог передан человеку, — не пробел: клиент
          // попросил менеджера или согласился передать вопрос, а «уточню у
          // коллеги» в таком ответе — про передачу, а не про нехватку
          // фактов. Иначе в пробелы попадало «да, передайте».
          if (handedOffIn(steps)) return
          await recordGapIfUnanswered(
            cfg.workspaceId,
            question,
            steps.map((s) => s.text).join("\n"),
          )
        }
      : undefined,
  })
}

/** Передал ли агент диалог человеку в этом ходе (вызвал requestHuman). */
export function handedOffIn(
  steps: ReadonlyArray<{ toolResults: ReadonlyArray<{ toolName: string; output?: unknown }> }>,
): boolean {
  return steps.some((s) =>
    s.toolResults.some(
      (r) =>
        r.toolName === "requestHuman" &&
        (r.output as { handedOver?: boolean } | undefined)?.handedOver === true,
    ),
  )
}

/** Id заказа, который агент сохранил в этом ходе (вызвал createOrder), или null. */
export function orderCreatedIn(
  steps: ReadonlyArray<{ toolResults: ReadonlyArray<{ toolName: string; output?: unknown }> }>,
): string | null {
  for (const s of steps) {
    for (const r of s.toolResults) {
      if (r.toolName !== "createOrder") continue
      const out = r.output as { created?: boolean; orderId?: string } | undefined
      if (out?.created === true && out.orderId) return out.orderId
    }
  }
  return null
}

export type AgentUIMessage = InferAgentUIMessage<ReturnType<typeof buildAgent>>
