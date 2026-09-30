import type { ToolSet } from "ai"
import { requestHuman } from "./request-human"
import { searchKnowledge } from "./search-knowledge"

export type ToolConfig = {
  workspaceId: string
  ragEnabled: boolean
  /** Диалог, в котором отвечает агент. Без него передавать человеку нечего —
   *  requestHuman не выдаётся, и модель о нём не знает. */
  conversationId?: string | null
  /** Канал диалога: от него зависит, что requestHuman велит сказать клиенту. */
  channel?: string
}

/**
 * Build the tool set for an agent. When RAG is disabled the knowledge tool is
 * omitted entirely (not passed as `undefined`), so the model never sees it.
 */
export function buildTools(cfg: ToolConfig): ToolSet {
  const tools: ToolSet = {}
  if (cfg.ragEnabled) tools.searchKnowledge = searchKnowledge(cfg.workspaceId)
  if (cfg.conversationId) {
    tools.requestHuman = requestHuman({
      workspaceId: cfg.workspaceId,
      conversationId: cfg.conversationId,
      channel: cfg.channel,
    })
  }
  return tools
}
