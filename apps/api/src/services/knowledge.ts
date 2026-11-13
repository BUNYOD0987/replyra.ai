import { db, schema } from "@replyra/db"
import { type IngestionPayload, QUEUE, getQueue } from "@replyra/queues"
import { and, asc, desc, eq, isNull } from "drizzle-orm"

/**
 * Поставить источник в очередь на обработку.
 *
 * Если постановка не удалась (Redis недоступен, очередь закрыта), источник
 * навсегда оставался в статусе «Обработка»: строка в базе есть, задачи нет,
 * никто её больше не создаст. Владелец видел вечный спиннер и не понимал, чего
 * ждёт. Помечаем такой источник ошибкой с причиной — тогда он хотя бы виден
 * как сломанный и его можно удалить и добавить заново.
 */
async function enqueue(sourceId: string, workspaceId: string) {
  const payload: IngestionPayload = { sourceId, workspaceId }
  try {
    await getQueue(QUEUE.ingestion).add("ingest", payload)
  } catch (e) {
    console.error(`[knowledge] не удалось поставить в очередь ${sourceId}:`, e)
    await db
      .update(schema.knowledgeSources)
      .set({
        status: "error",
        metaJson: JSON.stringify({ error: "enqueue_failed" }),
      })
      .where(eq(schema.knowledgeSources.id, sourceId))
      .catch(() => {})
  }
}

/**
 * `kind: "about"` — сведения о компании из интервью «Настроить в чате с ИИ».
 * Для агента это такой же источник, как любой другой. Метка нужна мастеру
 * запуска: адрес и часы работы — ещё не прайс, и шаг «Загрузите прайс» они
 * закрывать не должны (см. getKpiCounts).
 */
export async function createTextSource(
  workspaceId: string,
  name: string,
  text: string,
  kind?: "about",
) {
  const [src] = await db
    .insert(schema.knowledgeSources)
    .values({
      workspaceId,
      type: "text",
      name,
      status: "pending",
      metaJson: JSON.stringify(kind ? { text, kind } : { text }),
    })
    .returning()
  await enqueue(src.id, workspaceId)
  return src
}

/**
 * Google Таблица по ссылке: прайс и остатки, которые владелец правит сам.
 * Воркер выгружает лист как CSV и перечитывает его раз в полчаса
 * (apps/queue: services/ingest, services/sheet-refresh). В описании хранится
 * исходная ссылка — адрес выгрузки воркер собирает из неё сам.
 */
export async function createSheetSource(workspaceId: string, url: string) {
  const [src] = await db
    .insert(schema.knowledgeSources)
    .values({
      workspaceId,
      type: "sheet",
      name: url,
      status: "pending",
      metaJson: JSON.stringify({ url }),
    })
    .returning()
  await enqueue(src.id, workspaceId)
  return src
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
    .returning()
  await enqueue(src.id, workspaceId)
  return src
}

export async function createFileSource(
  workspaceId: string,
  name: string,
  mime: string,
  bytes: Uint8Array,
) {
  // The bytes travel through the database, not the local filesystem: the API
  // and the worker are separate containers in production, so a file written
  // here was never visible there — every upload failed with ENOENT while text
  // and URL sources worked, and nothing said why.
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new KnowledgeError("file_too_large")

  const [src] = await db
    .insert(schema.knowledgeSources)
    .values({
      workspaceId,
      type: "file",
      name,
      status: "pending",
      metaJson: JSON.stringify({ mime }),
      blobBase64: Buffer.from(bytes).toString("base64"),
    })
    .returning()
  await enqueue(src.id, workspaceId)
  // Файл целиком (base64) нужен только воркеру — в ответ кабинету он уходил
  // обратно, удваивая трафик загрузки.
  const { blobBase64: _file, ...created } = src
  return created
}

export class KnowledgeError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "KnowledgeError"
  }
}

/** Upload cap. Without one, `t.File()` accepted any size and wrote it
 *  straight through — an unauthenticated-adjacent way to fill the disk. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

/**
 * Import a whole website. Same guard as a single URL — the worker crawls
 * same-origin pages within hard caps and every request still goes through the
 * SSRF-safe fetch.
 */
export async function createSiteSource(workspaceId: string, url: string) {
  const [src] = await db
    .insert(schema.knowledgeSources)
    .values({
      workspaceId,
      type: "site",
      name: hostOf(url),
      status: "pending",
      metaJson: JSON.stringify({ url }),
    })
    .returning()
  await enqueue(src.id, workspaceId)
  return src
}

/** The domain reads better in the sources list than the full URL. */
function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url.slice(0, 80)
  }
}

export async function listSources(workspaceId: string) {
  return db
    .select({
      id: schema.knowledgeSources.id,
      type: schema.knowledgeSources.type,
      name: schema.knowledgeSources.name,
      status: schema.knowledgeSources.status,
      // Причина ошибки лежит в metaJson и никуда не отдавалась: владелец видел
      // красный статус «Ошибка» и не мог узнать, что именно не так —
      // недоступная ссылка, битый PDF или пустая страница. Чинить вслепую он,
      // разумеется, не мог.
      metaJson: schema.knowledgeSources.metaJson,
      createdAt: schema.knowledgeSources.createdAt,
    })
    .from(schema.knowledgeSources)
    .where(eq(schema.knowledgeSources.workspaceId, workspaceId))
    .orderBy(desc(schema.knowledgeSources.createdAt))
}

/** Принадлежит ли источник этому воркспейсу. Нужен роутам, чтобы отличать
 *  «пусто, потому что не проиндексирован» от «пусто, потому что чужой». */
export async function sourceBelongsTo(workspaceId: string, sourceId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.knowledgeSources.id })
    .from(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.id, sourceId),
        eq(schema.knowledgeSources.workspaceId, workspaceId),
      ),
    )
    .limit(1)
  return rows.length > 0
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
    .orderBy(asc(schema.knowledgeChunks.chunkIndex))
}

/** @returns false, если такого источника у этого воркспейса нет — чтобы роут
 *  ответил 404, а не сделал вид, что удаление прошло. */
export async function deleteSource(workspaceId: string, sourceId: string): Promise<boolean> {
  const rows = await db
    .delete(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.id, sourceId),
        eq(schema.knowledgeSources.workspaceId, workspaceId),
      ),
    )
    .returning({ id: schema.knowledgeSources.id })
  // knowledge_chunks cascade via FK.
  return rows.length > 0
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
    .limit(1)
  return rows.length > 0
}

/* ── Knowledge gaps ──────────────────────────────────────────── */

/**
 * What customers asked that the knowledge base could not answer, most-asked
 * first. Resolved rows drop out, so the list is a to-do rather than a log.
 */
export async function listKnowledgeGaps(workspaceId: string, limit = 20) {
  return db
    .select({
      id: schema.knowledgeGaps.id,
      query: schema.knowledgeGaps.query,
      askedCount: schema.knowledgeGaps.askedCount,
      lastAskedAt: schema.knowledgeGaps.lastAskedAt,
    })
    .from(schema.knowledgeGaps)
    .where(
      and(
        eq(schema.knowledgeGaps.workspaceId, workspaceId),
        isNull(schema.knowledgeGaps.resolvedAt),
      ),
    )
    .orderBy(desc(schema.knowledgeGaps.askedCount), desc(schema.knowledgeGaps.lastAskedAt))
    .limit(limit)
}

/**
 * Был ли у воркспейса хоть один диалог.
 *
 * Пустой список пробелов означает две противоположные вещи: «клиенты
 * спрашивали, и на всё нашёлся ответ» либо «никто ещё не написал». Без этого
 * признака кабинет показывал первое всегда — в том числе новичку, у которого
 * не было ни одного разговора. Хватает одной строки, поэтому limit(1).
 */
export async function hasAnyConversation(workspaceId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.conversations.id })
    .from(schema.conversations)
    .where(eq(schema.conversations.workspaceId, workspaceId))
    .limit(1)
  return rows.length > 0
}

/** Mark a gap handled. It reappears if a customer asks it again. */
export async function resolveKnowledgeGap(workspaceId: string, id: string): Promise<void> {
  await db
    .update(schema.knowledgeGaps)
    .set({ resolvedAt: new Date() })
    .where(and(eq(schema.knowledgeGaps.id, id), eq(schema.knowledgeGaps.workspaceId, workspaceId)))
}

/**
 * Поставить источник в очередь заново.
 *
 * Ошибка обработки чаще всего временная: сайт лежал, шлюз эмбеддингов ответил
 * 429, документ был занят. Раньше единственным выходом было удалить источник и
 * добавить заново — то есть заново искать файл или ссылку.
 */
export async function reingestSource(workspaceId: string, sourceId: string): Promise<boolean> {
  const [src] = await db
    .update(schema.knowledgeSources)
    .set({ status: "pending" })
    .where(
      and(
        eq(schema.knowledgeSources.id, sourceId),
        eq(schema.knowledgeSources.workspaceId, workspaceId),
      ),
    )
    .returning({ id: schema.knowledgeSources.id })
  if (!src) return false
  await enqueue(sourceId, workspaceId)
  return true
}
