import { ToolLoopAgent, isStepCount, type InferAgentUIMessage } from "ai";
import { DEFAULT_MODEL } from "./models";
import { buildTools } from "./tools";

export type AgentConfig = {
  /** Gateway model id, e.g. "google/gemini-3.1-flash-lite". */
  model?: string | null;
  systemPrompt: string;
  /** 0..1 sampling temperature (DB stores 0..100 int; caller divides). */
  temperature?: number;
  workspaceId: string;
  agentId: string;
  ragEnabled: boolean;
};

/**
 * Build a ToolLoopAgent from a stored agent config. The model runs through the
 * Vercel AI Gateway (plain `provider/model` string). Loops at most 8 steps so
 * a runaway tool cycle can't stream forever.
 */
export function buildAgent(cfg: AgentConfig) {
  return new ToolLoopAgent({
    model: cfg.model ?? DEFAULT_MODEL,
    instructions: cfg.systemPrompt,
    temperature: cfg.temperature,
    tools: buildTools({ workspaceId: cfg.workspaceId, ragEnabled: cfg.ragEnabled }),
    stopWhen: isStepCount(8),
  });
}

export type AgentUIMessage = InferAgentUIMessage<ReturnType<typeof buildAgent>>;
