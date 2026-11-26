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
  /** Как провайдер ждёт исходное фото: одиночное или массивом. */
  imageField: "image_url" | "image_urls"
}

/** Реестр моделей Kie.ai — собран автоматически из их документации (113 моделей; длительности — только проверенные по докам значения). */
export const STUDIO_MODELS: readonly StudioModel[] = [
  {
    id: "kling-4-0/image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Kling 4.0 — редактирование фото",
      en: "Kling 4.0 — photo edit",
      uz: "Kling 4.0 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "grok-imagine-image-2-0/image-edit",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Grok Imagine 2.0 — редактирование фото",
      en: "Grok Imagine 2.0 — photo edit",
      uz: "Grok Imagine 2.0 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "grok-imagine-image-2-0/segment-edit",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Grok Imagine 2.0 — редактирование фото",
      en: "Grok Imagine 2.0 — photo edit",
      uz: "Grok Imagine 2.0 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "grok-imagine/image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Grok Imagine — редактирование фото",
      en: "Grok Imagine — photo edit",
      uz: "Grok Imagine — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "nano-banana-pro",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Nano Banana — редактирование фото",
      en: "Nano Banana — photo edit",
      uz: "Nano Banana — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "seedream/5-5-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Seedream 5.5 — редактирование фото",
      en: "Seedream 5.5 — photo edit",
      uz: "Seedream 5.5 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "seedream/5-flash-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Seedream 5 Flash — редактирование фото",
      en: "Seedream 5 Flash — photo edit",
      uz: "Seedream 5 Flash — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "seedream/5-lite-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Seedream 5 Lite — редактирование фото",
      en: "Seedream 5 Lite — photo edit",
      uz: "Seedream 5 Lite — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "seedream/5-pro-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Seedream 5 Pro — редактирование фото",
      en: "Seedream 5 Pro — photo edit",
      uz: "Seedream 5 Pro — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "gpt-image-2-5-flare-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "GPT Image 2.5 Flare — редактирование фото",
      en: "GPT Image 2.5 Flare — photo edit",
      uz: "GPT Image 2.5 Flare — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-5-sunburst-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "GPT Image 2.5 Sunburst — редактирование фото",
      en: "GPT Image 2.5 Sunburst — photo edit",
      uz: "GPT Image 2.5 Sunburst — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-6/economy-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "GPT Image 2.6 Economy — редактирование фото",
      en: "GPT Image 2.6 Economy — photo edit",
      uz: "GPT Image 2.6 Economy — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16", "4:3", "21:9"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-6/flare-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "GPT Image 2.6 Flare — редактирование фото",
      en: "GPT Image 2.6 Flare — photo edit",
      uz: "GPT Image 2.6 Flare — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-6/sunburst-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "GPT Image 2.6 Sunburst — редактирование фото",
      en: "GPT Image 2.6 Sunburst — photo edit",
      uz: "GPT Image 2.6 Sunburst — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "GPT Image 2 — редактирование фото",
      en: "GPT Image 2 — photo edit",
      uz: "GPT Image 2 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image/1.5-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "GPT Image 1.5 — редактирование фото",
      en: "GPT Image 1.5 — photo edit",
      uz: "GPT Image 1.5 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "flux-2/flex-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Flux 2 Flex — редактирование фото",
      en: "Flux 2 Flex — photo edit",
      uz: "Flux 2 Flex — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "flux-2/pro-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Flux 2 Pro — редактирование фото",
      en: "Flux 2 Pro — photo edit",
      uz: "Flux 2 Pro — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "qwen/image-edit",
    kind: "image",
    tab: "imageToImage",
    label: { ru: "Qwen — редактирование фото", en: "Qwen — photo edit", uz: "Qwen — rasm tahriri" },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "qwen/image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: { ru: "Qwen — редактирование фото", en: "Qwen — photo edit", uz: "Qwen — rasm tahriri" },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "qwen2-1/image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Qwen 2.1 — редактирование фото",
      en: "Qwen 2.1 — photo edit",
      uz: "Qwen 2.1 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "qwen2/image-edit",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Qwen 2 — редактирование фото",
      en: "Qwen 2 — photo edit",
      uz: "Qwen 2 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "qwen3/image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Qwen 3 — редактирование фото",
      en: "Qwen 3 — photo edit",
      uz: "Qwen 3 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_urls",
  },
  {
    id: "qwen3/pro-image-to-image",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Qwen 3 Pro — редактирование фото",
      en: "Qwen 3 Pro — photo edit",
      uz: "Qwen 3 Pro — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_urls",
  },
  {
    id: "minimax-h3/image-edit",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "MiniMax H3 — редактирование фото",
      en: "MiniMax H3 — photo edit",
      uz: "MiniMax H3 — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16", "4:3", "3:4", "21:9"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "ideogram/character-edit",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Ideogram Character — редактирование фото",
      en: "Ideogram Character — photo edit",
      uz: "Ideogram Character — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "ideogram/character-remix",
    kind: "image",
    tab: "imageToImage",
    label: {
      ru: "Ideogram Character Remix — редактирование фото",
      en: "Ideogram Character Remix — photo edit",
      uz: "Ideogram Character Remix — rasm tahriri",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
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
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "kling-3.0-omni/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 3.0 Omni — фото в видео",
      en: "Kling 3.0 Omni — photo to video",
      uz: "Kling 3.0 Omni — foto video",
    },
    needsImage: true,
    durations: ["5", "10"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "kling-3.0-omni/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 3.0 Omni — референс в видео",
      en: "Kling 3.0 Omni — reference to video",
      uz: "Kling 3.0 Omni — referens video",
    },
    needsImage: true,
    durations: ["5", "10"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "kling-4.0/flash-keyframe-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 4.0 Flash — кейфреймы в видео",
      en: "Kling 4.0 Flash — keyframes to video",
      uz: "Kling 4.0 Flash — kadr video",
    },
    needsImage: false,
    durations: ["5", "10"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "kling-4.0/flash-reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 4.0 Flash — референс в видео",
      en: "Kling 4.0 Flash — reference to video",
      uz: "Kling 4.0 Flash — referens video",
    },
    needsImage: true,
    durations: ["5", "10"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "kling-4.0/keyframe-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 4.0 — кейфреймы в видео",
      en: "Kling 4.0 — keyframes to video",
      uz: "Kling 4.0 — kadr video",
    },
    needsImage: false,
    durations: ["5", "10"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "kling-4.0/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 4.0 — референс в видео",
      en: "Kling 4.0 — reference to video",
      uz: "Kling 4.0 — referens video",
    },
    needsImage: true,
    durations: ["5", "10"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "kling/v2-1-master-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 2.1 Master — фото в видео",
      en: "Kling 2.1 Master — photo to video",
      uz: "Kling 2.1 Master — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "kling/v3-turbo-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Kling 3.0 Turbo — фото в видео",
      en: "Kling 3.0 Turbo — photo to video",
      uz: "Kling 3.0 Turbo — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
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
    durations: ["6"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "bytedance/v1-lite-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Seedance 1.0 Lite — фото в видео",
      en: "Seedance 1.0 Lite — photo to video",
      uz: "Seedance 1.0 Lite — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "bytedance/v1-pro-fast-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Seedance 1.0 Pro Fast — фото в видео",
      en: "Seedance 1.0 Pro Fast — photo to video",
      uz: "Seedance 1.0 Pro Fast — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "bytedance/v1-pro-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Seedance 1.0 Pro — фото в видео",
      en: "Seedance 1.0 Pro — photo to video",
      uz: "Seedance 1.0 Pro — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "wan/2-5-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Wan 2.5 — фото в видео",
      en: "Wan 2.5 — photo to video",
      uz: "Wan 2.5 — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "wan/2-6-flash-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Wan 2.6 Flash — фото в видео",
      en: "Wan 2.6 Flash — photo to video",
      uz: "Wan 2.6 Flash — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "wan/2-6-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Wan 2.6 — фото в видео",
      en: "Wan 2.6 — photo to video",
      uz: "Wan 2.6 — foto video",
    },
    needsImage: true,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "wan/2-7-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Wan 2.7 — фото в видео",
      en: "Wan 2.7 — photo to video",
      uz: "Wan 2.7 — foto video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "pixverse-v6-max/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "PixVerse 6 Max — фото в видео",
      en: "PixVerse 6 Max — photo to video",
      uz: "PixVerse 6 Max — foto video",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "pixverse-v6/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "PixVerse 6 — фото в видео",
      en: "PixVerse 6 — photo to video",
      uz: "PixVerse 6 — foto video",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "pixverse-v6/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "PixVerse 6 — референс в видео",
      en: "PixVerse 6 — reference to video",
      uz: "PixVerse 6 — referens video",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "ltx/2-5-fast-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "LTX 2.5 Fast — фото в видео",
      en: "LTX 2.5 Fast — photo to video",
      uz: "LTX 2.5 Fast — foto video",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "ltx/2-5-pro-image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "LTX 2.5 Pro — фото в видео",
      en: "LTX 2.5 Pro — photo to video",
      uz: "LTX 2.5 Pro — foto video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "vidu-q4/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Vidu Q4 — фото в видео",
      en: "Vidu Q4 — photo to video",
      uz: "Vidu Q4 — foto video",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "vidu-q4/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Vidu Q4 — референс в видео",
      en: "Vidu Q4 — reference to video",
      uz: "Vidu Q4 — referens video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "minimax-h3/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "MiniMax H3 — фото в видео",
      en: "MiniMax H3 — photo to video",
      uz: "MiniMax H3 — foto video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "minimax-h3/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "MiniMax H3 — референс в видео",
      en: "MiniMax H3 — reference to video",
      uz: "MiniMax H3 — referens video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "magi-2/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Magi-2 — фото в видео",
      en: "Magi-2 — photo to video",
      uz: "Magi-2 — foto video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "magi-2/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "Magi-2 — референс в видео",
      en: "Magi-2 — reference to video",
      uz: "Magi-2 — referens video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "happyhorse-1-1/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "HappyHorse 1.1 — фото в видео",
      en: "HappyHorse 1.1 — photo to video",
      uz: "HappyHorse 1.1 — foto video",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "happyhorse-1-1/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "HappyHorse 1.1 — референс в видео",
      en: "HappyHorse 1.1 — reference to video",
      uz: "HappyHorse 1.1 — referens video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "happyhorse/image-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "HappyHorse — фото в видео",
      en: "HappyHorse — photo to video",
      uz: "HappyHorse — foto video",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "happyhorse/reference-to-video",
    kind: "video",
    tab: "imageToVideo",
    label: {
      ru: "HappyHorse — референс в видео",
      en: "HappyHorse — reference to video",
      uz: "HappyHorse — referens video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "grok-imagine-image-2-0/text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Grok Imagine 2.0 — картинка из описания",
      en: "Grok Imagine 2.0 — image from text",
      uz: "Grok Imagine 2.0 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "grok-imagine/text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Grok Imagine — картинка из описания",
      en: "Grok Imagine — image from text",
      uz: "Grok Imagine — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "nano-banana-2",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Nano Banana 2 — картинка из описания",
      en: "Nano Banana 2 — image from text",
      uz: "Nano Banana 2 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "nano-banana-2-1",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Nano Banana 2.1 — картинка из описания",
      en: "Nano Banana 2.1 — image from text",
      uz: "Nano Banana 2.1 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "nano-banana-2-lite",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Nano Banana 2 Lite — картинка из описания",
      en: "Nano Banana 2 Lite — image from text",
      uz: "Nano Banana 2 Lite — matndan rasm",
    },
    needsImage: true,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_urls",
  },
  {
    id: "google/imagen4",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Imagen 4 — картинка из описания",
      en: "Imagen 4 — image from text",
      uz: "Imagen 4 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "google/imagen4-fast",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Imagen 4 Fast — картинка из описания",
      en: "Imagen 4 Fast — image from text",
      uz: "Imagen 4 Fast — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "google/imagen4-ultra",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Imagen 4 Ultra — картинка из описания",
      en: "Imagen 4 Ultra — image from text",
      uz: "Imagen 4 Ultra — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: true,
    imageField: "image_url",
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
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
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
    durations: [] as const,
    aspectRatios: ["1:1", "16:9"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "seedream/5-5-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Seedream 5.5 — картинка из описания",
      en: "Seedream 5.5 — image from text",
      uz: "Seedream 5.5 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "seedream/5-flash-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Seedream 5 Flash — картинка из описания",
      en: "Seedream 5 Flash — image from text",
      uz: "Seedream 5 Flash — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "seedream/5-lite-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Seedream 5 Lite — картинка из описания",
      en: "Seedream 5 Lite — image from text",
      uz: "Seedream 5 Lite — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "seedream/5-pro-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Seedream 5 Pro — картинка из описания",
      en: "Seedream 5 Pro — image from text",
      uz: "Seedream 5 Pro — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "bytedance/seedream-v4-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Seedream 4 — картинка из описания",
      en: "Seedream 4 — image from text",
      uz: "Seedream 4 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "wan/2-7-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Wan 2.7 — картинка из описания",
      en: "Wan 2.7 — image from text",
      uz: "Wan 2.7 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "wan/2-7-image-pro",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Wan 2.7 Pro — картинка из описания",
      en: "Wan 2.7 Pro — image from text",
      uz: "Wan 2.7 Pro — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-5-flare-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "GPT Image 2.5 Flare — картинка из описания",
      en: "GPT Image 2.5 Flare — image from text",
      uz: "GPT Image 2.5 Flare — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-5-sunburst-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "GPT Image 2.5 Sunburst — картинка из описания",
      en: "GPT Image 2.5 Sunburst — image from text",
      uz: "GPT Image 2.5 Sunburst — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-6/economy-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "GPT Image 2.6 Economy — картинка из описания",
      en: "GPT Image 2.6 Economy — image from text",
      uz: "GPT Image 2.6 Economy — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16", "4:3", "21:9"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-6/flare-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "GPT Image 2.6 Flare — картинка из описания",
      en: "GPT Image 2.6 Flare — image from text",
      uz: "GPT Image 2.6 Flare — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-6/sunburst-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "GPT Image 2.6 Sunburst — картинка из описания",
      en: "GPT Image 2.6 Sunburst — image from text",
      uz: "GPT Image 2.6 Sunburst — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image-2-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "GPT Image 2 — картинка из описания",
      en: "GPT Image 2 — image from text",
      uz: "GPT Image 2 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "gpt-image/1.5-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "GPT Image 1.5 — картинка из описания",
      en: "GPT Image 1.5 — image from text",
      uz: "GPT Image 1.5 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "flux-2/flex-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Flux 2 Flex — картинка из описания",
      en: "Flux 2 Flex — image from text",
      uz: "Flux 2 Flex — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "flux-2/pro-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Flux 2 Pro — картинка из описания",
      en: "Flux 2 Pro — image from text",
      uz: "Flux 2 Pro — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "flux-3/klein-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Flux 3 Klein — картинка из описания",
      en: "Flux 3 Klein — image from text",
      uz: "Flux 3 Klein — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "qwen/text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Qwen — картинка из описания",
      en: "Qwen — image from text",
      uz: "Qwen — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "qwen2-1/text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Qwen 2.1 — картинка из описания",
      en: "Qwen 2.1 — image from text",
      uz: "Qwen 2.1 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "qwen2/text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Qwen 2 — картинка из описания",
      en: "Qwen 2 — image from text",
      uz: "Qwen 2 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "qwen3/pro-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Qwen 3 Pro — картинка из описания",
      en: "Qwen 3 Pro — image from text",
      uz: "Qwen 3 Pro — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "qwen3/text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Qwen 3 — картинка из описания",
      en: "Qwen 3 — image from text",
      uz: "Qwen 3 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "minimax-h3/text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "MiniMax H3 — картинка из описания",
      en: "MiniMax H3 — image from text",
      uz: "MiniMax H3 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16", "4:3", "3:4", "21:9"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "ideogram/character",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Ideogram Character — картинка из описания",
      en: "Ideogram Character — image from text",
      uz: "Ideogram Character — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "ideogram/v3-text-to-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Ideogram 3.0 — картинка из описания",
      en: "Ideogram 3.0 — image from text",
      uz: "Ideogram 3.0 — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "z-image",
    kind: "image",
    tab: "textToImage",
    label: {
      ru: "Z-Image — картинка из описания",
      en: "Z-Image — image from text",
      uz: "Z-Image — matndan rasm",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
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
    durations: ["5"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "kling-3.0-omni/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Kling 3.0 Omni — текст в видео",
      en: "Kling 3.0 Omni — text to video",
      uz: "Kling 3.0 Omni — matn video",
    },
    needsImage: false,
    durations: ["5", "10"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "kling/v2-1-master-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Kling 2.1 Master — текст в видео",
      en: "Kling 2.1 Master — text to video",
      uz: "Kling 2.1 Master — matn video",
    },
    needsImage: false,
    durations: ["5"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "kling/v3-turbo-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Kling 3.0 Turbo — текст в видео",
      en: "Kling 3.0 Turbo — text to video",
      uz: "Kling 3.0 Turbo — matn video",
    },
    needsImage: false,
    durations: ["5"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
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
    durations: ["6"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "bytedance/v1-lite-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Seedance 1.0 Lite — текст в видео",
      en: "Seedance 1.0 Lite — text to video",
      uz: "Seedance 1.0 Lite — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "bytedance/v1-pro-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Seedance 1.0 Pro — текст в видео",
      en: "Seedance 1.0 Pro — text to video",
      uz: "Seedance 1.0 Pro — matn video",
    },
    needsImage: false,
    durations: ["5"] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "wan/2-5-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Wan 2.5 — текст в видео",
      en: "Wan 2.5 — text to video",
      uz: "Wan 2.5 — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "wan/2-6-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Wan 2.6 — текст в видео",
      en: "Wan 2.6 — text to video",
      uz: "Wan 2.6 — matn video",
    },
    needsImage: false,
    durations: ["5"] as const,
    aspectRatios: [] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "wan/2-7-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Wan 2.7 — текст в видео",
      en: "Wan 2.7 — text to video",
      uz: "Wan 2.7 — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: [] as const,
    supportsNegative: true,
    imageField: "image_url",
  },
  {
    id: "pixverse-v6-max/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "PixVerse 6 Max — текст в видео",
      en: "PixVerse 6 Max — text to video",
      uz: "PixVerse 6 Max — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "pixverse-v6/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "PixVerse 6 — текст в видео",
      en: "PixVerse 6 — text to video",
      uz: "PixVerse 6 — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "ltx/2-5-fast-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "LTX 2.5 Fast — текст в видео",
      en: "LTX 2.5 Fast — text to video",
      uz: "LTX 2.5 Fast — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "ltx/2-5-pro-text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "LTX 2.5 Pro — текст в видео",
      en: "LTX 2.5 Pro — text to video",
      uz: "LTX 2.5 Pro — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "minimax-h3/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "MiniMax H3 — текст в видео",
      en: "MiniMax H3 — text to video",
      uz: "MiniMax H3 — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "magi-2/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "Magi-2 — текст в видео",
      en: "Magi-2 — text to video",
      uz: "Magi-2 — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "happyhorse-1-1/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "HappyHorse 1.1 — текст в видео",
      en: "HappyHorse 1.1 — text to video",
      uz: "HappyHorse 1.1 — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
  },
  {
    id: "happyhorse/text-to-video",
    kind: "video",
    tab: "textToVideo",
    label: {
      ru: "HappyHorse — текст в видео",
      en: "HappyHorse — text to video",
      uz: "HappyHorse — matn video",
    },
    needsImage: false,
    durations: [] as const,
    aspectRatios: ["1:1", "16:9", "9:16"] as const,
    supportsNegative: false,
    imageField: "image_url",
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
    payload[model.imageField] = [input.imageUrl]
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
