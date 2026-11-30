import type { ToolSet } from "ai"
import { type StockLookup, checkStock } from "./check-stock"
import { createOrder } from "./create-order"
import { requestHuman } from "./request-human"
import { searchKnowledge } from "./search-knowledge"
import { tagConversation } from "./tag-conversation"
import { type WebhookToolDef, attachWebhookTools } from "./webhook"

export type ToolConfig = {
  workspaceId: string
  ragEnabled: boolean
  /** Диалог, в котором отвечает агент. Без него передавать человеку нечего —
   *  requestHuman не выдаётся, и модель о нём не знает. */
  conversationId?: string | null
  /** Канал диалога: от него зависит, что requestHuman велит сказать клиенту. */
  channel?: string
  /** Поиск в складской системе воркспейса. Нет подключения — нет и инструмента:
   *  модель не должна знать о складе, которого у магазина нет. */
  stockLookup?: StockLookup | null
  /** Пользовательские HTTP-инструменты агента (см. tools/webhook.ts).
   *  Пустой список — модель о них не знает. */
  webhookTools?: WebhookToolDef[]
}

/**
 * Build the tool set for an agent. When RAG is disabled the knowledge tool is
 * omitted entirely (not passed as `undefined`), so the model never sees it.
 */
export function buildTools(cfg: ToolConfig): ToolSet {
  const tools: ToolSet = {}
  if (cfg.ragEnabled) tools.searchKnowledge = searchKnowledge(cfg.workspaceId)
  if (cfg.stockLookup) tools.checkStock = checkStock(cfg.stockLookup)
  if (cfg.conversationId) {
    tools.requestHuman = requestHuman({
      workspaceId: cfg.workspaceId,
      conversationId: cfg.conversationId,
      channel: cfg.channel,
    })
    // Заказ привязан к диалогу так же, как передача человеку: без диалога
    // владельцу не к чему было бы вернуться.
    tools.createOrder = createOrder({
      workspaceId: cfg.workspaceId,
      conversationId: cfg.conversationId,
      channel: cfg.channel,
    })
    // Теги диалога — как заказ: без диалога помечать нечего.
    tools.tagConversation = tagConversation({
      workspaceId: cfg.workspaceId,
      conversationId: cfg.conversationId,
    })
  }
  // Пользовательские инструменты-вебхуки — последними, чтобы видеть занятые
  // имена и не перекрыть системные (attach сам фильтрует).
  if (cfg.webhookTools?.length) {
    attachWebhookTools(tools, cfg.webhookTools, {
      conversationId: cfg.conversationId,
      channel: cfg.channel,
    })
  }
  return tools
}

export { attachWebhookTools }
