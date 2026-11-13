import { db, schema } from "@replyra/db"
import { type IngestionPayload, QUEUE, getQueue } from "@replyra/queues"
import { eq } from "drizzle-orm"

/**
 * Плановое перечитывание Google Таблиц.
 *
 * Таблицу владелец правит сам: поменял цену, снял товар с продажи — агент
 * должен узнать об этом без кнопки «Обновить». Раз в полчаса каждая таблица
 * ставится на обычную ингестию; воркер сам поймёт по отпечатку содержимого,
 * менялось ли что-то, и если нет — не тронет ни эмбеддинги, ни статус
 * (workers/ingestion.worker).
 */
export const SHEET_REFRESH_EVERY_MS = 30 * 60_000

/**
 * Перечитываем готовые таблицы и таблицы в ошибке. Вторые — потому что у
 * отказа «таблица закрыта» в кабинете нет кнопки «Повторить»: владелец
 * открывает доступ в Google, и поднять источник после этого можем только мы.
 *
 * Не трогаем то, что уже в очереди, и источник, где вместо таблицы чужая
 * ссылка: она таблицей не станет.
 */
function needsRefresh(status: string, metaJson: string | null): boolean {
  if (status === "pending" || status === "processing") return false
  if (status !== "error") return true
  try {
    return (JSON.parse(metaJson ?? "{}") as { error?: string }).error !== "sheet_link_invalid"
  } catch {
    return true
  }
}

/** Поставить таблицы на перечитывание. Возвращает, сколько поставлено. */
export async function refreshSheetSources(nowMs: number = Date.now()): Promise<number> {
  const rows = await db
    .select({
      id: schema.knowledgeSources.id,
      workspaceId: schema.knowledgeSources.workspaceId,
      status: schema.knowledgeSources.status,
      metaJson: schema.knowledgeSources.metaJson,
    })
    .from(schema.knowledgeSources)
    .where(eq(schema.knowledgeSources.type, "sheet"))

  // Номер получасового окна в id задачи: BullMQ отбросит повтор в том же
  // окне, так что рестарт воркера не даёт второй сверки.
  const slot = Math.floor(nowMs / SHEET_REFRESH_EVERY_MS)
  let queued = 0
  for (const r of rows) {
    if (!needsRefresh(r.status, r.metaJson)) continue
    const payload: IngestionPayload = { sourceId: r.id, workspaceId: r.workspaceId }
    await getQueue(QUEUE.ingestion).add("ingest", payload, { jobId: `sheet-${r.id}-${slot}` })
    queued++
  }
  return queued
}
