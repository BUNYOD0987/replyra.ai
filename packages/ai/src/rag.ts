import { and, cosineDistance, desc, eq, gt, or, sql, ilike } from "drizzle-orm";
import { db, schema } from "@linza/db";
import { embedQuery } from "./embed";

/**
 * Retrieve the most similar knowledge chunks for a query, scoped to a
 * workspace. The workspace filter is mandatory — cross-workspace leakage is a
 * hard boundary (see the isolation test).
 *
 * v2: hybrid retrieval — cosine similarity OR keyword ILIKE fallback.
 * The previous cosine-only path with minSimilarity=0.3 failed on cross-language
 * queries (Uzbek question vs English source) where cosine similarity drops to
 * ~0.2, and on short queries where embedding quality is low.
 *
 * Strategy:
 * 1. Cosine similarity search (threshold lowered to 0.15 for multilingual)
 * 2. Keyword ILIKE fallback — if semantic returns <3 results, also search by
 *    keywords extracted from the query (handles "narx" → "price" type gaps)
 * 3. Deduplicate by content, return top-K sorted by similarity
 */
export async function retrieveChunks(args: {
  workspaceId: string;
  query: string;
  topK?: number;
  minSimilarity?: number;
}): Promise<Array<{ content: string; similarity: number; sourceId: string }>> {
  const { workspaceId, query, topK = 5, minSimilarity = 0.15 } = args;
  const embedding = await embedQuery(query);
  const similarity = sql<number>`1 - (${cosineDistance(
    schema.knowledgeChunks.embedding,
    embedding,
  )})`;

  // 1. Semantic search
  const semanticResults = await db
    .select({
      content: schema.knowledgeChunks.content,
      sourceId: schema.knowledgeChunks.sourceId,
      similarity,
    })
    .from(schema.knowledgeChunks)
    .where(
      and(
        eq(schema.knowledgeChunks.workspaceId, workspaceId),
        gt(similarity, minSimilarity),
      ),
    )
    .orderBy(desc(similarity))
    .limit(topK);

  // 2. If semantic search found enough, return as-is
  if (semanticResults.length >= 3) {
    return semanticResults;
  }

  // 3. Keyword fallback — extract meaningful words (>3 chars) and ILIKE search
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 5); // top 5 keywords

  if (words.length > 0) {
    const keywordConditions = words.map((w) =>
      ilike(schema.knowledgeChunks.content, `%${w}%`),
    );

    const keywordResults = await db
      .select({
        content: schema.knowledgeChunks.content,
        sourceId: schema.knowledgeChunks.sourceId,
        similarity: sql<number>`0.1`.as("similarity"),
      })
      .from(schema.knowledgeChunks)
      .where(
        and(
          eq(schema.knowledgeChunks.workspaceId, workspaceId),
          or(...keywordConditions),
        ),
      )
      .limit(topK);

    // Merge + deduplicate by content
    const seen = new Set(semanticResults.map((r) => r.content));
    const merged = [
      ...semanticResults,
      ...keywordResults.filter((r) => {
        if (seen.has(r.content)) return false;
        seen.add(r.content);
        return true;
      }),
    ];

    return merged.slice(0, topK);
  }

  return semanticResults;
}
