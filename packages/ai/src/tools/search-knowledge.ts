import { tool } from "ai";
import { z } from "zod";
import { retrieveChunks } from "../rag";

/**
 * Knowledge-base search tool. Retrieves the most relevant chunks from the
 * workspace's ingested sources (pgvector cosine similarity + keyword fallback,
 * workspace-scoped).
 *
 * v2: the tool now encourages the LLM to try multiple query phrasings
 * (including English) if the first search returns nothing — this helps with
 * cross-language knowledge bases (Uzbek query → English source).
 */
export const searchKnowledge = (workspaceId: string) =>
  tool({
    description:
      "Search the workspace knowledge base for information relevant to the user's question. ALWAYS try this tool first before answering factual questions about the business, products, prices, policies, hours, or location. If the first search returns no results, try rephrasing the query in English or Russian.",
    inputSchema: z.object({
      query: z
        .string()
        .describe(
          "What to look up in the knowledge base. Use keywords the documents might contain (e.g. 'price', 'address', 'delivery', 'narx', 'manzil').",
        ),
    }),
    execute: async ({ query }) => {
      const chunks = await retrieveChunks({
        workspaceId,
        query,
        topK: 5,
        minSimilarity: 0.15,
      });
      if (chunks.length === 0) {
        return {
          results: [],
          note: "No relevant information found. Try rephrasing the query in English or Russian.",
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
