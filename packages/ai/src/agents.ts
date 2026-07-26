import { type InferAgentUIMessage, ToolLoopAgent, isStepCount } from "ai"
import { DEFAULT_MODEL } from "./models"
import { buildTools } from "./tools"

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
 * Build a ToolLoopAgent from a stored agent config. The model runs through the
 * Vercel AI Gateway (plain `provider/model` string). Loops at most 8 steps so
 * a runaway tool cycle can't stream forever.
 */
export function buildAgent(cfg: AgentConfig) {
  return new ToolLoopAgent({
    model: cfg.model ?? DEFAULT_MODEL,
    instructions: cfg.knowledgeContext
      ? `${cfg.systemPrompt}\n\n${PLAIN_TEXT_RULE}\n\n${cfg.knowledgeContext}`
      : `${cfg.systemPrompt}\n\n${PLAIN_TEXT_RULE}`,
    temperature: cfg.temperature,
    tools: buildTools({ workspaceId: cfg.workspaceId, ragEnabled: cfg.ragEnabled }),
    stopWhen: isStepCount(8),
  })
}

export type AgentUIMessage = InferAgentUIMessage<ReturnType<typeof buildAgent>>
