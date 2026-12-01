import { type MaintenancePayload, maintenancePayload } from "@replyra/queues"
import type { Job } from "bullmq"
import { refreshInstagramTokens } from "../services/instagram-tokens"
import { keepWarm } from "../services/keep-warm"
import { sendDigests } from "../services/owner-digest"
import { pruneOldErrors, pruneOldStatusDays, pruneOldStockLookups } from "../services/prune"
import { refreshSheetSources } from "../services/sheet-refresh"
import { STATUS_PROBE_TASK, probeComponents, recordProbe } from "../services/status-monitor"

/** Имя задачи чистки. Одно место, чтобы планировщик и обработчик не разъехались. */
export const PRUNE_ERRORS_TASK = "prune-errors"
/** Самопроверка сайта (бывший подогрев Vercel) — см. services/keep-warm. */
export const WARM_WEB_TASK = "warm-web"
/** Продление токенов входа через Instagram — см. services/instagram-tokens. */
export const REFRESH_IG_TOKENS_TASK = "refresh-ig-tokens"
/** Перечитывание Google Таблиц из базы знаний — см. services/sheet-refresh. */
export const REFRESH_SHEETS_TASK = "refresh-sheets"
/** Дневная сводка владельцу в 9 утра — см. services/owner-digest. */
export const OWNER_DIGEST_TASK = "owner-digest"
/** Минутный замер аптайма — живёт в services/status-monitor, сюда идёт задачей обслуживания. */
export { STATUS_PROBE_TASK } from "../services/status-monitor"

/**
 * Обслуживание. Раньше был только эхо-ответ для e2e-теста; теперь сюда же
 * приходит регулярная чистка platform_errors (см. services/prune).
 *
 * Эхо оставлено: на нём держится проверка живости очереди.
 */
export async function processMaintenance(job: Job): Promise<{ ok: true; task: string }> {
  const data: MaintenancePayload = maintenancePayload.parse(job.data)

  if (data.task === WARM_WEB_TASK) {
    await keepWarm()
  }

  if (data.task === REFRESH_IG_TOKENS_TASK) {
    const r = await refreshInstagramTokens()
    if (r.refreshed || r.failed) {
      console.log(`[queue] токены Instagram: продлено ${r.refreshed}, не продлено ${r.failed}`)
    }
  }

  if (data.task === REFRESH_SHEETS_TASK) {
    const n = await refreshSheetSources()
    if (n > 0) console.log(`[queue] Google Таблицы: поставлено на сверку — ${n}`)
  }

  if (data.task === OWNER_DIGEST_TASK) {
    const n = await sendDigests()
    if (n > 0) console.log(`[queue] сводка: отправлено владельцам — ${n}`)
  }

  if (data.task === PRUNE_ERRORS_TASK) {
    const n = await pruneOldErrors()
    if (n > 0) console.log(`[queue] чистка: удалено записей об ошибках — ${n}`)
    // Та же ночная задача чистит журнал проверок склада: отдельное расписание
    // ради одного DELETE — лишняя запись в Redis, за которой тоже надо следить.
    const lookups = await pruneOldStockLookups()
    if (lookups > 0) console.log(`[queue] чистка: удалено проверок склада — ${lookups}`)
    // И дневной журнал аптайма: страница статуса смотрит не дальше
    // STATUS_RETENTION_DAYS.
    await pruneOldStatusDays()
  }

  if (data.task === STATUS_PROBE_TASK) {
    const r = await probeComponents()
    await recordProbe(r)
  }

  return { ok: true, task: data.task }
}
