import { type ModelMessage, generateText } from "ai"
import { type AgentConfig, buildAgent } from "./agents"
import { DEFAULT_MODEL } from "./models"

/** Non-streaming agent reply — used by background channels (e.g. Telegram). */
export async function generateAgentReply(
  cfg: AgentConfig,
  messages: ModelMessage[],
): Promise<{
  text: string
  usage: { inputTokens: number; outputTokens: number }
}> {
  const result = await buildAgent(cfg).generate({ messages })
  return {
    text: result.text,
    usage: {
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
    },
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
