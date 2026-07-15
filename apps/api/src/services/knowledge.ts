import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { and, asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import { getQueue, type IngestionPayload, QUEUE } from "@replyra/queues";

const DATA_DIR =
  process.env.KNOWLEDGE_DIR ?? join(process.cwd(), ".data", "knowledge");

async function enqueue(sourceId: string, workspaceId: string) {
  const payload: IngestionPayload = { sourceId, workspaceId };
  await getQueue(QUEUE.ingestion).add("ingest", payload);
}

export async function createTextSource(
  workspaceId: string,
  name: string,
  text: string,
) {
  const [src] = await db
    .insert(schema.knowledgeSources)
    .values({
      workspaceId,
      type: "text",
      name,
      status: "pending",
      metaJson: JSON.stringify({ text }),
    })
    .returning();
  await enqueue(src.id, workspaceId);
  return src;
}

export async function createUrlSource(workspaceId: string, url: string) {
  const [src] = await db
    .insert(schema.knowledgeSources)
    .values({
      workspaceId,
      type: "url",
      name: url,
      status: "pending",
      metaJson: JSON.stringify({ url }),
    })
    .returning();
  await enqueue(src.id, workspaceId);
  return src;
}

export async function createFileSource(
  workspaceId: string,
  name: string,
  mime: string,
  bytes: Uint8Array,
) {
  const [src] = await db
    .insert(schema.knowledgeSources)
    .values({ workspaceId, type: "file", name, status: "pending", metaJson: "{}" })
    .returning();
  await mkdir(DATA_DIR, { recursive: true });
  const path = join(DATA_DIR, src.id);
  await writeFile(path, bytes);
  await db
    .update(schema.knowledgeSources)
    .set({ metaJson: JSON.stringify({ path, mime }) })
    .where(eq(schema.knowledgeSources.id, src.id));
  await enqueue(src.id, workspaceId);
  return src;
}

export async function listSources(workspaceId: string) {
  return db
    .select({
      id: schema.knowledgeSources.id,
      type: schema.knowledgeSources.type,
      name: schema.knowledgeSources.name,
      status: schema.knowledgeSources.status,
      createdAt: schema.knowledgeSources.createdAt,
    })
    .from(schema.knowledgeSources)
    .where(eq(schema.knowledgeSources.workspaceId, workspaceId))
    .orderBy(desc(schema.knowledgeSources.createdAt));
}

export async function getChunks(workspaceId: string, sourceId: string) {
  return db
    .select({
      chunkIndex: schema.knowledgeChunks.chunkIndex,
      content: schema.knowledgeChunks.content,
    })
    .from(schema.knowledgeChunks)
    .where(
      and(
        eq(schema.knowledgeChunks.sourceId, sourceId),
        eq(schema.knowledgeChunks.workspaceId, workspaceId),
      ),
    )
    .orderBy(asc(schema.knowledgeChunks.chunkIndex));
}

export async function deleteSource(workspaceId: string, sourceId: string) {
  await db
    .delete(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.id, sourceId),
        eq(schema.knowledgeSources.workspaceId, workspaceId),
      ),
    );
  // knowledge_chunks cascade via FK.
}

/** True if the workspace has at least one ready knowledge source. */
export async function hasKnowledge(workspaceId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.knowledgeSources.id })
    .from(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.workspaceId, workspaceId),
        eq(schema.knowledgeSources.status, "ready"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
