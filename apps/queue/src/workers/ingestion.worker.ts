import { chunkText, embedTexts } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { ingestionPayload } from "@replyra/queues"
import { isPermanentIngestError } from "@replyra/shared/knowledge-errors"
import { type Job, UnrecoverableError } from "bullmq"
import { eq } from "drizzle-orm"
import { extractSourceText } from "../services/ingest"

/** Full RAG ingestion: read → parse → chunk → embed → store, with progress. */
export async function processIngestion(job: Job): Promise<{ ok: true; chunks: number }> {
  const { sourceId, workspaceId } = ingestionPayload.parse(job.data)

  const [src] = await db
    .select()
    .from(schema.knowledgeSources)
    .where(eq(schema.knowledgeSources.id, sourceId))
    .limit(1)
  if (!src) return { ok: true, chunks: 0 }

  try {
    await db
      .update(schema.knowledgeSources)
      .set({ status: "processing" })
      .where(eq(schema.knowledgeSources.id, sourceId))
    await job.updateProgress(10)

    const meta = src.metaJson ? JSON.parse(src.metaJson) : {}
    const text = await extractSourceText(src.type, { ...meta, name: src.name }, src.blobBase64)
    // Excel, CSV, Word, TXT: строка — это товар или абзац, резать по ней.
    // PDF — нет: там перенос посреди фразы.
    const isPdf = /pdf/i.test(meta.mime ?? "") || /\.pdf$/i.test(src.name)
    const chunks = chunkText(text, { lines: src.type === "file" && !isPdf })
    await job.updateProgress(40)
    if (chunks.length === 0) throw new Error("no_text_extracted")

    const embeddings = await embedTexts(chunks)
    if (embeddings.length !== chunks.length) {
      // Never zip mismatched arrays: chunks[i] would get embedding undefined
      // and become invisible to vector search. Fail the job instead.
      throw new Error(
        `embedding_count_mismatch: ${embeddings.length} embeddings for ${chunks.length} chunks`,
      )
    }
    await job.updateProgress(80)

    // Idempotent re-ingest: drop any prior chunks first.
    await db.delete(schema.knowledgeChunks).where(eq(schema.knowledgeChunks.sourceId, sourceId))
    await db.insert(schema.knowledgeChunks).values(
      chunks.map((content, i) => ({
        sourceId,
        workspaceId,
        content,
        embedding: embeddings[i],
        chunkIndex: i,
        tokenCount: Math.ceil(content.length / 4),
      })),
    )

    await db
      .update(schema.knowledgeSources)
      // Clear the upload blob: it exists only to carry the bytes from the API
      // container to this one, and keeping it would grow the table by the size
      // of every file ever uploaded.
      .set({ status: "ready", blobBase64: null })
      .where(eq(schema.knowledgeSources.id, sourceId))
    await job.updateProgress(100)
    return { ok: true, chunks: chunks.length }
  } catch (e) {
    const prevMeta = src.metaJson ? JSON.parse(src.metaJson) : {}
    await db
      .update(schema.knowledgeSources)
      .set({
        status: "error",
        metaJson: JSON.stringify({ ...prevMeta, error: (e as Error).message }),
      })
      .where(eq(schema.knowledgeSources.id, sourceId))
    // Битый или пустой файл не починится повтором: раньше задача честно
    // падала пять раз подряд с той же ошибкой, занимая очередь, а кабинет
    // всё это время звал «попробуйте ещё раз». Такие отказы — без ретраев.
    if (isPermanentIngestError((e as Error).message)) {
      throw new UnrecoverableError((e as Error).message)
    }
    throw e
  }
}
