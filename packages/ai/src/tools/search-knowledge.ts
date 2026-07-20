import { db, schema } from "@replyra/db"
import { tool } from "ai"
import { inArray, sql } from "drizzle-orm"
import { z } from "zod"
import { retrieveChunks } from "../rag"

/**
 * Knowledge-base search tool. Retrieves the most relevant chunks from the
 * workspace's ingested sources (pgvector cosine similarity + keyword fallback,
 * workspace-scoped).
 *
 * v2: the tool encourages the LLM to try multiple query phrasings (including
 * English) if the first search returns nothing — this helps with cross-language
 * knowledge bases (Uzbek query → English source).
 *
 * v3: every result now names the DOCUMENT it came from.
 *
 * That is the whole difference between this product and a scripted bot, and it
 * was being thrown away one line before the model saw it: `retrieveChunks`
 * returns `sourceId`, and the tool dropped it. The model could state a price
 * with total confidence and neither it nor the owner could say where the price
 * came from — which is exactly the question a business owner asks first when an
 * answer is wrong. With the name attached, the agent can cite it, the owner can
 * check it, and a wrong answer points straight at the document to fix.
 */
export const searchKnowledge = (workspaceId: string) =>
  tool({
    description:
      "Search the workspace knowledge base for information relevant to the user's question. ALWAYS try this tool first before answering factual questions about the business, products, prices, policies, hours, or location. If the first search returns no results, try rephrasing the query in English or Russian. Each result names the document it came from — mention that document when the answer depends on it.",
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
      })
      if (chunks.length === 0) {
        // Record the miss. A question the knowledge base could not answer is
        // the single most useful thing the owner can learn from their bot, and
        // it was being thrown away — the agent said "I don't know" and nobody
        // ever found out what about. Best-effort: a failure here must never
        // cost the customer their reply.
        void recordGap(workspaceId, query).catch(() => {})
        return {
          results: [],
          note: "No relevant information found. Try rephrasing the query in English or Russian.",
        }
      }

      // One extra query for the whole batch, not one per chunk.
      const ids = [...new Set(chunks.map((c) => c.sourceId))]
      const names = new Map<string, string>()
      try {
        const rows = await db
          .select({ id: schema.knowledgeSources.id, name: schema.knowledgeSources.name })
          .from(schema.knowledgeSources)
          .where(inArray(schema.knowledgeSources.id, ids))
        for (const r of rows) names.set(r.id, r.name)
      } catch {
        // A missing title must never cost the customer their answer.
      }

      return {
        results: chunks.map((c) => ({
          text: c.content,
          source: names.get(c.sourceId) ?? "",
          similarity: Number(c.similarity.toFixed(3)),
        })),
      }
    },
  })

/**
 * Merge repeats so the owner reads one line per real gap, not one per phrasing.
 * Deliberately crude: lowercase, strip punctuation, collapse whitespace. A
 * smarter clustering would be nicer and would also make the list unpredictable
 * — the owner should recognise their customers' own words.
 */
function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200)
}

async function recordGap(workspaceId: string, query: string): Promise<void> {
  const normalized = normalizeQuery(query)
  if (normalized.length < 3) return
  await db
    .insert(schema.knowledgeGaps)
    .values({ workspaceId, query: query.slice(0, 500), normalized })
    .onConflictDoUpdate({
      target: [schema.knowledgeGaps.workspaceId, schema.knowledgeGaps.normalized],
      set: {
        askedCount: sql`${schema.knowledgeGaps.askedCount} + 1`,
        lastAskedAt: new Date(),
        // Asked again after being marked handled → it is not handled.
        resolvedAt: null,
      },
    })
}
