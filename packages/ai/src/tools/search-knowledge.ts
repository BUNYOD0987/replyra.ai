import { tool } from "ai";
import { z } from "zod";

/**
 * Knowledge-base search tool.
 *
 * STUB until Phase 6 (RAG on pgvector). The interface is final — Phase 6
 * only swaps the `execute` body for a real vector query scoped to
 * `workspaceId`. Callers and the agent contract do not change.
 */
export const searchKnowledge = (workspaceId: string) =>
  tool({
    description:
      "Search the workspace knowledge base for information relevant to the user's question.",
    inputSchema: z.object({
      query: z.string().describe("What to look up in the knowledge base"),
    }),
    execute: async ({ query }) => {
      // Phase 6 will replace this with a pgvector similarity search over
      // `workspaceId`'s ingested sources.
      void workspaceId;
      void query;
      return {
        results: [] as Array<{ text: string; source: string }>,
        note: "Knowledge base search becomes available after Phase 6.",
      };
    },
  });
