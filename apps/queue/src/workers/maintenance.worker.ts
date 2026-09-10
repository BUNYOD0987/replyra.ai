import { type MaintenancePayload, maintenancePayload } from "@replyra/queues"
import type { Job } from "bullmq"
import { warmWeb } from "../services/keep-warm"
import { pruneOldErrors } from "../services/prune"

/** Имя задачи чистки. Одно место, чтобы планировщик и обработчик не разъехались. */
export const PRUNE_ERRORS_TASK = "prune-errors"
/** Подогрев веба на Vercel — см. services/keep-warm. */
export const WARM_WEB_TASK = "warm-web"

/**
 * Обслуживание. Раньше был только эхо-ответ для e2e-теста; теперь сюда же
 * приходит регулярная чистка platform_errors (см. services/prune).
 *
 * Эхо оставлено: на нём держится проверка живости очереди.
 */
export async function processMaintenance(job: Job): Promise<{ ok: true; task: string }> {
  const data: MaintenancePayload = maintenancePayload.parse(job.data)

  if (data.task === WARM_WEB_TASK) {
    await warmWeb()
  }

  if (data.task === PRUNE_ERRORS_TASK) {
    const n = await pruneOldErrors()
    if (n > 0) console.log(`[queue] чистка: удалено записей об ошибках — ${n}`)
  }

  return { ok: true, task: data.task }
}
