import { and, cosineDistance, desc, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@linza/db";
import { embedQuery } from "./embed";

/**
 * Retrieve the most similar knowledge chunks for a query, scoped to a
 * workspace. The workspace filter is mandatory — cross-workspace leakage is a
 * hard boundary (see the isolation test).
 */
export async function retrieveChunks(args: {
  workspaceId: string;
  query: string;
  topK?: number;
  minSimilarity?: number;
}): Promise<Array<{ content: string; similarity: number; sourceId: string }>> {
  // 0.3 cosine — tuned for short queries + Uzbek/multilingual text, where
  // legitimate matches land ~0.4 and noise stays below ~0.28.
  const { workspaceId, query, topK = 5, minSimilarity = 0.3 } = args;
  const embedding = await embedQuery(query);
  const similarity = sql<number>`1 - (${cosineDistance(schema.knowledgeChunks.embedding, embedding)})`;
  return db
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
}
