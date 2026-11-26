import { db, schema } from "@replyra/db"
import { type StudioJobPayload, studioJobPayload } from "@replyra/queues"
import {
  type StudioJobInput,
  StudioProviderError,
  createStudioTask,
  getStudioModel,
  pollStudioTask,
} from "@replyra/shared"
import type { Job } from "bullmq"
import { eq } from "drizzle-orm"

/**
 * AI Studio worker: одна задача = одна генерация (видео или картинка).
 *
 * Асинхронность провайдера (генерация от секунд до 10 минут) закрываем
 * поллингом прямо внутри процессора: BullMQ-джоба висит активной, воркер
 * ждёт ответа с растущей паузой (2с → 10с). Ретраи BullMQ для этой очереди
 * избыточны — генерация платная, повтор не запрошен клиентом, поэтому провал
 * помечаем в БД с человеческой причиной, а не крутим attempts.
 */

const POLL_START_MS = 2000
const POLL_MAX_MS = 10_000
/** Потолок ожидания: видео максимум ~10 минут; дольше — уже не догнать. */
const POLL_TIMEOUT_MS = 12 * 60 * 1000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function setJob(jobId: string, patch: Partial<typeof schema.studioJobs.$inferInsert>) {
  await db
    .update(schema.studioJobs)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(schema.studioJobs.id, jobId))
}

export async function processStudioJob(job: Job<StudioJobPayload>): Promise<void> {
  const { jobId } = studioJobPayload.parse(job.data)
  const [row] = await db
    .select()
    .from(schema.studioJobs)
    .where(eq(schema.studioJobs.id, jobId))
    .limit(1)
  if (!row || row.status === "done") return

  const model = getStudioModel(row.model)
  if (!model) {
    await setJob(jobId, { status: "failed", error: "Неизвестная модель" })
    return
  }

  try {
    await setJob(jobId, { status: "running" })

    const input: StudioJobInput = {
      prompt: row.prompt,
      imageUrl: row.imageUrl ?? undefined,
      duration: row.durationSec ? String(row.durationSec) : undefined,
      aspectRatio: row.aspectRatio ?? undefined,
      negativePrompt: row.negativePrompt ?? undefined,
    }

    const taskId = await createStudioTask(model, input)
    await setJob(jobId, { taskId })

    // Поллинг: растущая пауза, мягкий таймаут.
    const startedAt = Date.now()
    let delay = POLL_START_MS
    for (;;) {
      await sleep(delay)
      const result = await pollStudioTask(taskId)
      if (result.state === "success") {
        // Провайдер хранит файл 14 дней — покажем это честно в UI.
        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
        await setJob(jobId, {
          status: "done",
          resultUrl: result.resultUrl,
          creditsCost: result.credits,
          expiresAt,
        })
        return
      }
      if (result.state === "fail") {
        await setJob(jobId, { status: "failed", error: result.message })
        return
      }
      if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
        await setJob(jobId, {
          status: "failed",
          error: "Генерация заняла слишком долго — попробуй ещё раз",
        })
        return
      }
      delay = Math.min(delay * 1.5, POLL_MAX_MS)
    }
  } catch (err) {
    const message =
      err instanceof StudioProviderError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Неизвестная ошибка"
    console.error(`[studio] job ${jobId} failed:`, message)
    await setJob(jobId, { status: "failed", error: message }).catch(() => {})
    // Джобу не ретраим: платная генерация, повтор должен быть осознанным
    // действием пользователя из UI.
    job.opts.attempts = 1
  }
}
