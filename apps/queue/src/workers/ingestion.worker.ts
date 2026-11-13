import { createHash } from "node:crypto"
import { chunkText, embedTexts } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { ingestionPayload } from "@replyra/queues"
import { isPermanentIngestError } from "@replyra/shared/knowledge-errors"
import { type Job, UnrecoverableError } from "bullmq"
import { eq } from "drizzle-orm"
import { extractSourceText } from "../services/ingest"

/** Отпечаток текста источника: по нему видно, менялась ли таблица. */
function fingerprint(text: string): string {
  return createHash("sha256").update(text).digest("hex")
}

/** Full RAG ingestion: read → parse → chunk → embed → store, with progress. */
export async function processIngestion(job: Job): Promise<{ ok: true; chunks: number }> {
  const { sourceId, workspaceId } = ingestionPayload.parse(job.data)

  const [src] = await db
    .select()
    .from(schema.knowledgeSources)
    .where(eq(schema.knowledgeSources.id, sourceId))
    .limit(1)
  if (!src) return { ok: true, chunks: 0 }

  // Google Таблицу перечитываем по расписанию (services/sheet-refresh). Если
  // источник уже готов, это плановое обновление: статус не трогаем, пока не
  // появится что записать. «Обрабатывается» раз в полчаса оставляло бы агента
  // без базы знаний — он подключает её только при готовом источнике.
  const isSheet = src.type === "sheet"
  const refresh = isSheet && src.status === "ready"

  try {
    if (!refresh) {
      await db
        .update(schema.knowledgeSources)
        .set({ status: "processing" })
        .where(eq(schema.knowledgeSources.id, sourceId))
    }
    await job.updateProgress(10)

    const meta = src.metaJson ? JSON.parse(src.metaJson) : {}
    const text = await extractSourceText(src.type, { ...meta, name: src.name }, src.blobBase64)

    // Таблица: отпечаток содержимого и время сверки. Причина прошлой ошибки
    // стирается — раз дочитали до сюда, доступ есть.
    const { error: _staleError, ...cleanMeta } = meta
    const sheetMeta = isSheet
      ? JSON.stringify({
          ...cleanMeta,
          contentHash: fingerprint(text),
          syncedAt: new Date().toISOString(),
        })
      : null
    // Ничего не изменилось — не платим за эмбеддинги и не перезаписываем
    // фрагменты: только отмечаем, что сверились.
    if (refresh && meta.contentHash === fingerprint(text)) {
      await db
        .update(schema.knowledgeSources)
        .set({ metaJson: sheetMeta })
        .where(eq(schema.knowledgeSources.id, sourceId))
      return { ok: true, chunks: 0 }
    }
    // Excel, CSV, Word, TXT: строка — это товар или абзац, резать по ней.
    // PDF — нет: там перенос посреди фразы.
    const isPdf = /pdf/i.test(meta.mime ?? "") || /\.pdf$/i.test(src.name)
    const chunks = chunkText(text, { lines: (src.type === "file" && !isPdf) || isSheet })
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
      .set({ status: "ready", blobBase64: null, ...(sheetMeta ? { metaJson: sheetMeta } : {}) })
      .where(eq(schema.knowledgeSources.id, sourceId))
    await job.updateProgress(100)
    return { ok: true, chunks: chunks.length }
  } catch (e) {
    // Плановое обновление споткнулось о временный сбой (сеть, 5xx у Google,
    // эмбеддинги): источник остаётся готовым со старыми данными — следующая
    // сверка через полчаса. Прайс получасовой давности лучше, чем никакого.
    if (refresh && !isPermanentIngestError((e as Error).message)) {
      console.warn(
        `[queue] таблица не обновилась, оставляем прежние данные: ${(e as Error).message}`,
      )
      throw e
    }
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
