import { db, schema } from "@replyra/db"
import { QUEUE, getQueue, videoJobPayload } from "@replyra/queues"
import {
  VIDEO_DURATIONS,
  VIDEO_MODELS,
  type VideoDuration,
  VideoProviderError,
  isVideoReady,
} from "@replyra/shared"
import { and, desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/** Лимит на размер фото (байты в base64 ≈ ×1.37; берём 5 МБ исходника). */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"])

const DEFAULT_MODEL = "kling-2.6/image-to-video"
const DEFAULT_DURATION: VideoDuration = "5"

/** Публичный адрес этого API — из него собираем ссылку на загруженную картинку. */
function publicImageUrl(id: string): string {
  const base = process.env.API_URL ?? "http://localhost:3002"
  return `${base.replace(/\/+$/, "")}/video/images/${id}`
}

export const videoModule = new Elysia({ prefix: "/video", tags: ["video"] })
  .use(authPlugin)
  // GET /video/status — доступна ли студия (ключ провайдера + модели).
  .get("/status", () => ({
    ready: isVideoReady(),
    models: VIDEO_MODELS,
    durations: VIDEO_DURATIONS,
  }))

  // POST /video/images — загрузить фото товара, получить публичный URL.
  .post(
    "/images",
    async ({ user, body, set }) => {
      if (!isVideoReady()) {
        set.status = 503
        return { error: "Студия ещё не подключена" }
      }
      const ws = await requireUserWorkspace(user.id)

      const sep = body.dataUrl.indexOf(",")
      const meta = sep >= 0 ? body.dataUrl.slice(0, sep) : ""
      const b64 = sep >= 0 ? body.dataUrl.slice(sep + 1) : body.dataUrl
      const mimeMatch = /data:([^;]+)/.exec(meta)
      const mime = mimeMatch?.[1] ?? "image/jpeg"
      if (!ALLOWED_IMAGE_MIME.has(mime)) {
        set.status = 400
        return { error: "Нужен JPEG, PNG или WebP" }
      }
      const size = Math.floor((b64.length * 3) / 4)
      if (size > MAX_IMAGE_BYTES) {
        set.status = 413
        return { error: "Фото больше 5 МБ" }
      }

      const [row] = await db
        .insert(schema.videoImages)
        .values({ workspaceId: ws.id, mime, blobBase64: b64 })
        .returning()
      return { id: row.id, url: publicImageUrl(row.id) }
    },
    { auth: true, body: t.Object({ dataUrl: t.String({ maxLength: 8 * 1024 * 1024 }) }) },
  )

  // GET /video/images/:id — публично, по негадаемому UUID: этот адрес
  // передаётся провайдеру генерации, который залогиниться не может.
  .get("/images/:id", async ({ params, set }) => {
    const [row] = await db
      .select()
      .from(schema.videoImages)
      .where(eq(schema.videoImages.id, params.id))
      .limit(1)
    if (!row) {
      set.status = 404
      return "not found"
    }
    const bytes = Buffer.from(row.blobBase64, "base64")
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": row.mime,
        "cache-control": "public, max-age=86400",
      },
    })
  })

  // POST /video/jobs — создать генерацию (фото + промпт + модель).
  .post(
    "/jobs",
    async ({ user, body, set }) => {
      if (!isVideoReady()) {
        set.status = 503
        return { error: "Студия ещё не подключена" }
      }
      const ws = await requireUserWorkspace(user.id)

      const model = body.model in VIDEO_MODELS ? body.model : DEFAULT_MODEL
      const duration = (
        (VIDEO_DURATIONS as readonly string[]).includes(body.duration)
          ? body.duration
          : DEFAULT_DURATION
      ) as VideoDuration
      const prompt = body.prompt.trim()
      if (prompt.length < 3) {
        set.status = 400
        return { error: "Опиши, что должно происходить в видео" }
      }
      if (body.imageUrl.startsWith(publicImageUrl(""))) {
        // Наш собственный адрес — проверим принадлежность воркспейсу.
        const imageId = body.imageUrl.split("/").pop() ?? ""
        const [image] = await db
          .select()
          .from(schema.videoImages)
          .where(and(eq(schema.videoImages.id, imageId), eq(schema.videoImages.workspaceId, ws.id)))
          .limit(1)
        if (!image) {
          set.status = 400
          return { error: "Фото не найдено" }
        }
      } else {
        set.status = 400
        return { error: "Сначала загрузи фото через студию" }
      }

      const [job] = await db
        .insert(schema.videoJobs)
        .values({
          workspaceId: ws.id,
          model,
          prompt,
          imageUrl: body.imageUrl,
          durationSec: Number(duration) || 5,
        })
        .returning()

      const payload = videoJobPayload.parse({ jobId: job.id })
      await getQueue(QUEUE.video).add("generate", payload, { jobId: job.id })

      return job
    },
    {
      auth: true,
      body: t.Object({
        imageUrl: t.String({ maxLength: 2048 }),
        prompt: t.String({ maxLength: 2000 }),
        model: t.String({ default: DEFAULT_MODEL }),
        duration: t.String({ default: DEFAULT_DURATION }),
      }),
    },
  )

  // GET /video/jobs — история генераций воркспейса.
  .get(
    "/jobs",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return db
        .select()
        .from(schema.videoJobs)
        .where(eq(schema.videoJobs.workspaceId, ws.id))
        .orderBy(desc(schema.videoJobs.createdAt))
        .limit(50)
    },
    { auth: true },
  )

  .onError(({ code, error, set }) => {
    if (error instanceof VideoProviderError) {
      set.status = 502
      return { error: error.message }
    }
    if (code === "VALIDATION" || code === "PARSE") {
      set.status = 400
      return { error: "Неверный формат запроса" }
    }
    set.status = 500
    return { error: "Внутренняя ошибка" }
  })
