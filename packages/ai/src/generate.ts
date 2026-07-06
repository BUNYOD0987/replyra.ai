import type { ModelMessage } from "ai";
import { type AgentConfig, buildAgent } from "./agents";

/** Non-streaming agent reply — used by background channels (e.g. Telegram). */
export async function generateAgentReply(
  cfg: AgentConfig,
  messages: ModelMessage[],
): Promise<{
  text: string;
  usage: { inputTokens: number; outputTokens: number };
}> {
  const result = await buildAgent(cfg).generate({ messages });
  return {
    text: result.text,
    usage: {
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
    },
  };
}
