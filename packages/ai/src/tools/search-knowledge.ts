import { tool } from "ai";
import { z } from "zod";
import { retrieveChunks } from "../rag";

/**
 * Knowledge-base search tool. Retrieves the most relevant chunks from the
 * workspace's ingested sources (pgvector cosine similarity, workspace-scoped).
 */
export const searchKnowledge = (workspaceId: string) =>
  tool({
    description:
      "Search the workspace knowledge base for information relevant to the user's question. Use it before answering factual questions about the business, its products, or policies.",
    inputSchema: z.object({
      query: z.string().describe("What to look up in the knowledge base"),
    }),
    execute: async ({ query }) => {
      const chunks = await retrieveChunks({ workspaceId, query, topK: 5 });
      if (chunks.length === 0) {
        return {
          results: [],
          note: "No relevant information found in the knowledge base.",
        };
      }
      return {
        results: chunks.map((c) => ({
          text: c.content,
          similarity: Number(c.similarity.toFixed(3)),
        })),
      };
    },
  });
