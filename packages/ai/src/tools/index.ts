import type { ToolSet } from "ai";
import { searchKnowledge } from "./search-knowledge";

export type ToolConfig = {
  workspaceId: string;
  ragEnabled: boolean;
};

/**
 * Build the tool set for an agent. When RAG is disabled the knowledge tool is
 * omitted entirely (not passed as `undefined`), so the model never sees it.
 */
export function buildTools(cfg: ToolConfig): ToolSet {
  if (!cfg.ragEnabled) return {};
  return {
    searchKnowledge: searchKnowledge(cfg.workspaceId),
  };
}
