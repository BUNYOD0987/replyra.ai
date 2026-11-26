/**
 * AI Studio — генерация видео из фото через Kie.ai (агрегатор моделей).
 *
 * Провайдер один — интерфейс один. Когда появится прямой контракт с Kling /
 * Seedance, меняем реализацию createTask/pollTask, а таблицу, воркер и UI не
 * трогаем: они работают со status/taskId/videoUrl. Живёт в shared, потому что
 * задачу создаёт API, а опрашивает воркер.
 *
 * Kie API (docs.kie.ai):
 *   POST /api/v1/jobs/createTask  { model, input, callBackUrl? } → { taskId }
 *   GET  /api/v1/jobs/recordInfo?taskId=… → { state, resultJson, … }
 *   Состояния: waiting | queuing | generating | success | fail.
 *   resultJson — JSON-строка: { resultUrls: string[] }.
 *   Сгенерированные файлы хранятся у провайдера 14 дней.
 */

const KIE_BASE = "https://api.kie.ai/api/v1"

/** Модели, которые показываем в кабинете. Ключ — id Kie, значение — подпись. */
export const VIDEO_MODELS = {
  "kling-2.6/image-to-video": "Kling 2.6 — фото в видео",
  "kling/v2-1-master-image-to-video": "Kling 2.1 Master — фото в видео",
} as const

export type VideoModelId = keyof typeof VIDEO_MODELS

/** Длительность клипа в секундах — у Kling это строка ("5" | "10"). */
export const VIDEO_DURATIONS = ["5", "10"] as const
export type VideoDuration = (typeof VIDEO_DURATIONS)[number]

export function isVideoReady(): boolean {
  return Boolean(process.env.KIE_API_KEY)
}

export class VideoProviderError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

function authHeaders(): Record<string, string> {
  const key = process.env.KIE_API_KEY
  if (!key) throw new VideoProviderError("not_configured", "KIE_API_KEY не задан")
  return { Authorization: `Bearer ${key}`, "content-type": "application/json" }
}

/** Kie возвращает HTTP 200 даже на ошибку — код надо проверять в теле. */
async function readKieJson(res: Response, what: string): Promise<Record<string, unknown>> {
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!json) throw new VideoProviderError("bad_response", `${what}: пустой ответ`)
  const code = Number(json.code)
  if (code !== 200) {
    throw new VideoProviderError(
      String(code || "error"),
      `${what}: ${String(json.msg ?? "неизвестная ошибка")}`,
    )
  }
  return (json.data as Record<string, unknown>) ?? {}
}

export async function createVideoTask(args: {
  model: string
  prompt: string
  imageUrl: string
  duration: VideoDuration
}): Promise<string> {
  const res = await fetch(`${KIE_BASE}/jobs/createTask`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      model: args.model,
      input: {
        prompt: args.prompt,
        image_urls: [args.imageUrl],
        duration: args.duration,
        sound: false,
      },
    }),
  })
  const data = await readKieJson(res, "createTask")
  const taskId = data.taskId
  if (typeof taskId !== "string" || !taskId) {
    throw new VideoProviderError("no_task", "createTask: провайдер не вернул taskId")
  }
  return taskId
}

export type TaskResult =
  | { state: "pending" }
  | { state: "success"; videoUrl: string; credits: number | null }
  | { state: "fail"; message: string }

export async function pollVideoTask(taskId: string): Promise<TaskResult> {
  const res = await fetch(`${KIE_BASE}/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`, {
    headers: authHeaders(),
  })
  const data = await readKieJson(res, "recordInfo")
  const state = String(data.state ?? "")
  if (state === "success") {
    let resultUrls: string[] = []
    try {
      const parsed = JSON.parse(String(data.resultJson ?? "{}")) as {
        resultUrls?: string[]
      }
      resultUrls = Array.isArray(parsed.resultUrls) ? parsed.resultUrls : []
    } catch {
      // resultJson в unexpected виде — упадём ниже с понятной ошибкой.
    }
    const videoUrl = resultUrls[0]
    if (!videoUrl) throw new VideoProviderError("empty_result", "Задача успешна, но без ссылки")
    const credits = Number(data.creditsConsumed ?? 0) || null
    return { state: "success", videoUrl, credits }
  }
  if (state === "fail") {
    return {
      state: "fail",
      message: String(data.failMsg ?? data.failCode ?? "провайдер вернул fail"),
    }
  }
  return { state: "pending" }
}
