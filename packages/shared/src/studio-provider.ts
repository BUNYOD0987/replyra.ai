import { z } from "zod"

/**
 * AI Studio — единый слой над моделями генерации через Kie.ai (агрегатор).
 *
 * Провайдер один — интерфейс один. Когда появится прямой контракт с Kling /
 * Seedance, меняем реализацию createTask/pollTask, а таблицу, воркер и UI не
 * трогаем: они работают со status/taskId/resultUrl. Живёт в shared, потому
 * что задачу создаёт API, а опрашивает воркер.
 *
 * Kie Market API (docs.kie.ai) — единый для всех моделей:
 *   POST /api/v1/jobs/createTask  { model, input, callBackUrl? } → { taskId }
 *   GET  /api/v1/jobs/recordInfo?taskId=… → { state, resultJson, … }
 *   Состояния: waiting | queuing | generating | success | fail.
 *   resultJson — JSON-строка: { resultUrls: string[] }.
 *   Сгенерированные файлы хранятся у провайдера 14 дней.
 */

const KIE_BASE = "https://api.kie.ai/api/v1"

export type StudioKind = "video" | "image"
export type StudioTab = "imageToVideo" | "textToVideo" | "textToImage" | "imageToImage"

export type StudioModel = {
  id: string
  kind: StudioKind
  tab: StudioTab
  label: { ru: string; en: string; uz: string }
  /** true — модели нужен imageUrl, false — только промпт. */
  needsImage: boolean
  /** Допустимые длительности в секундах (видео-модели). */
  durations: readonly string[]
  /** Допустимые соотношения сторон (там, где их поддерживает модель). */
  aspectRatios: readonly string[]
  /** Поддерживает ли negative prompt (Kling). */
  supportsNegative: boolean
}

/** Kling-семейство: длительности 5/10 с, negative prompt. */
const KLING_DURATIONS = ["5", "10"] as const
const ASPECTS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const
const GROK_ASPECTS = ["1:1", "16:9", "9:16"] as const

export const STUDIO_MODELS: readonly StudioModel[] = [
  {
    id: "kling-2.6/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 2.6 — фото в видео",
      en: "Kling 2.6 — photo to video",
      uz: "Kling 2.6 — foto video",
    },
    needsImage: true,
    durations: KLING_DURATIONS,
    aspectRatios: [],
    supportsNegative: true,
  },
  {
    id: "kling/v2-5-turbo-image-to-video-pro",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 2.5 Turbo Pro — фото в видео",
      en: "Kling 2.5 Turbo Pro — photo to video",
      uz: "Kling 2.5 Turbo Pro — foto video",
    },
    needsImage: true,
    durations: KLING_DURATIONS,
    aspectRatios: [],
    supportsNegative: true,
  },
  {
    id: "grok-imagine/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Grok Imagine — фото в видео",
      en: "Grok Imagine — photo to video",
      uz: "Grok Imagine — foto video",
    },
    needsImage: true,
    durations: KLING_DURATIONS,
    aspectRatios: GROK_ASPECTS,
    supportsNegative: false,
  },
  {
    id: "kling-2.6/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Kling 2.6 — текст в видео",
      en: "Kling 2.6 — text to video",
      uz: "Kling 2.6 — matn video",
    },
    needsImage: false,
    durations: KLING_DURATIONS,
    aspectRatios: ASPECTS,
    supportsNegative: true,
  },
  {
    id: "kling/v3-turbo-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Kling 3 Turbo — текст в видео",
      en: "Kling 3 Turbo — text to video",
      uz: "Kling 3 Turbo — matn video",
    },
    needsImage: false,
    durations: KLING_DURATIONS,
    aspectRatios: ASPECTS,
    supportsNegative: false,
  },
  {
    id: "grok-imagine/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Grok Imagine — текст в видео",
      en: "Grok Imagine — text to video",
      uz: "Grok Imagine — matn video",
    },
    needsImage: false,
    durations: KLING_DURATIONS,
    aspectRatios: GROK_ASPECTS,
    supportsNegative: false,
  },
  {
    id: "google/nano-banana",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Nano Banana — картинка из описания",
      en: "Nano Banana — image from text",
      uz: "Nano Banana — matndan rasm",
    },
    needsImage: false,
    durations: [],
    aspectRatios: ASPECTS,
    supportsNegative: false,
  },
  {
    id: "seedream/4.5-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Seedream 4.5 — картинка из описания",
      en: "Seedream 4.5 — image from text",
      uz: "Seedream 4.5 — matndan rasm",
    },
    needsImage: false,
    durations: [],
    aspectRatios: ASPECTS,
    supportsNegative: false,
  },
  {
    id: "google/nano-banana-edit",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Nano Banana — редактирование фото",
      en: "Nano Banana — photo edit",
      uz: "Nano Banana — rasm tahriri",
    },
    needsImage: true,
    durations: [],
    aspectRatios: ASPECTS,
    supportsNegative: false,
  },
]

export const DEFAULT_STUDIO_MODEL = "kling-2.6/image-to-video"

export function getStudioModel(id: string): StudioModel | undefined {
  return STUDIO_MODELS.find((m) => m.id === id)
}

/** Показывать ли студию в кабинете (ключ провайдера задан). */
export function isStudioReady(): boolean {
  return Boolean(process.env.KIE_API_KEY)
}

export class StudioProviderError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

function authHeaders(): Record<string, string> {
  const key = process.env.KIE_API_KEY
  if (!key) throw new StudioProviderError("not_configured", "KIE_API_KEY не задан")
  return { Authorization: `Bearer ${key}`, "content-type": "application/json" }
}

/** Kie возвращает HTTP 200 даже на ошибку — код надо проверять в теле. */
async function readKieJson(res: Response, what: string): Promise<Record<string, unknown>> {
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!json) throw new StudioProviderError("bad_response", `${what}: пустой ответ`)
  const code = Number(json.code)
  if (code !== 200) {
    throw new StudioProviderError(
      String(code || "error"),
      `${what}: ${String(json.msg ?? "неизвестная ошибка")}`,
    )
  }
  return (json.data as Record<string, unknown>) ?? {}
}

export const studioJobInput = z.object({
  prompt: z.string().min(1),
  imageUrl: z.string().optional(),
  duration: z.string().optional(),
  aspectRatio: z.string().optional(),
  negativePrompt: z.string().optional(),
})
export type StudioJobInput = z.infer<typeof studioJobInput>

/** Собрать input под конкретную модель — у каждой свой набор полей. */
export function buildStudioInput(
  model: StudioModel,
  input: StudioJobInput,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { prompt: input.prompt }

  if (model.tab === "imageToVideo" || model.tab === "imageToImage") {
    if (!input.imageUrl) {
      throw new StudioProviderError("no_image", "Модели нужно фото")
    }
    // Grok и Nano едят массив image_urls, Kling — одиночное image_url.
    if (model.id.startsWith("grok-imagine") || model.id.startsWith("google/")) {
      payload.image_urls = [input.imageUrl]
    } else {
      payload.image_url = input.imageUrl
    }
  }

  if (model.kind === "video" && input.duration && model.durations.includes(input.duration)) {
    payload.duration = input.duration
    // Kling: без звука на старте (дешевле и предсказуемее).
    if (model.id.startsWith("kling")) payload.sound = false
  }

  if (input.aspectRatio && model.aspectRatios.includes(input.aspectRatio)) {
    payload.aspect_ratio = input.aspectRatio
  }

  if (input.negativePrompt && model.supportsNegative) {
    payload.negative_prompt = input.negativePrompt
  }

  return payload
}

export async function createStudioTask(model: StudioModel, input: StudioJobInput): Promise<string> {
  const res = await fetch(`${KIE_BASE}/jobs/createTask`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      model: model.id,
      input: buildStudioInput(model, input),
    }),
  })
  const data = await readKieJson(res, "createTask")
  const taskId = data.taskId
  if (typeof taskId !== "string" || !taskId) {
    throw new StudioProviderError("no_task", "createTask: провайдер не вернул taskId")
  }
  return taskId
}

export type TaskResult =
  | { state: "pending" }
  | { state: "success"; resultUrl: string; credits: number | null }
  | { state: "fail"; message: string }

export async function pollStudioTask(taskId: string): Promise<TaskResult> {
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
      // resultJson в неожиданном виде — упадём ниже с понятной ошибкой.
    }
    const resultUrl = resultUrls[0]
    if (!resultUrl) throw new StudioProviderError("empty_result", "Задача успешна, но без ссылки")
    const credits = Number(data.creditsConsumed ?? 0) || null
    return { state: "success", resultUrl, credits }
  }
  if (state === "fail") {
    return {
      state: "fail",
      message: String(data.failMsg ?? data.failCode ?? "провайдер вернул fail"),
    }
  }
  return { state: "pending" }
}
