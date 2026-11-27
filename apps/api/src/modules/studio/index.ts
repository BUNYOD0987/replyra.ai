import { db, schema } from "@replyra/db"
import { QUEUE, getQueue, studioJobPayload } from "@replyra/queues"
import {
  DEFAULT_STUDIO_MODEL,
  STUDIO_MODELS,
  StudioProviderError,
  getStudioModel,
  isStudioReady,
} from "@replyra/shared"
import { and, desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/** Лимит на размер фото (байты в base64 ≈ ×1.37; берём 5 МБ исходника). */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"])

/** Публичный адрес этого API — из него собираем ссылку на загруженную картинку. */
function publicImageUrl(id: string): string {
  const base = process.env.API_URL ?? "http://localhost:3002"
  return `${base.replace(/\/+$/, "")}/studio/images/${id}`
}

/** Что видит клиент: модели с их возможностями. */
function modelsPayload() {
  return STUDIO_MODELS.map((m) => ({
    id: m.id,
    kind: m.kind,
    tab: m.tab,
    label: m.label,
    needsImage: m.needsImage,
    durations: m.durations,
    aspectRatios: m.aspectRatios,
    supportsNegative: m.supportsNegative,
  }))
}

export const studioModule = new Elysia({ prefix: "/studio", tags: ["studio"] })
  .use(authPlugin)
  // GET /studio/status — доступна ли студия + реестр моделей.
  .get("/status", () => ({
    ready: isStudioReady(),
    models: modelsPayload(),
  }))

  // POST /studio/images — загрузить исходное фото, получить публичный URL.
  .post(
    "/images",
    async ({ user, body, set }) => {
      if (!isStudioReady()) {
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
        .insert(schema.studioImages)
        .values({ workspaceId: ws.id, mime, blobBase64: b64 })
        .returning()
      return { id: row.id, url: publicImageUrl(row.id) }
    },
    { auth: true, body: t.Object({ dataUrl: t.String({ maxLength: 8 * 1024 * 1024 }) }) },
  )

  // GET /studio/images/:id — публично, по негадаемому UUID: этот адрес
  // передаётся провайдеру генерации, который залогиниться не может.
  .get("/images/:id", async ({ params, set }) => {
    // UUID до запроса к базе: нулевой байт или другой мусор в id иначе
    // доходит до Postgres и валит запрос ошибкой кодировки (500 + стек
    // в логах на каждый сканер, стучащийся с мусорным id).
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) {
      set.status = 404
      return "not found"
    }
    const [row] = await db
      .select()
      .from(schema.studioImages)
      .where(eq(schema.studioImages.id, params.id))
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

  // POST /studio/jobs — создать генерацию.
  .post(
    "/jobs",
    async ({ user, body, set }) => {
      if (!isStudioReady()) {
        set.status = 503
        return { error: "Студия ещё не подключена" }
      }
      const ws = await requireUserWorkspace(user.id)

      const model = getStudioModel(body.model)
      if (!model) {
        set.status = 400
        return { error: "Неизвестная модель" }
      }

      const prompt = body.prompt.trim()
      if (prompt.length < 3) {
        set.status = 400
        return { error: "Опиши, что нужно получить" }
      }

      let imageUrl: string | null = null
      if (model.needsImage) {
        if (!body.imageUrl || !body.imageUrl.startsWith(publicImageUrl(""))) {
          set.status = 400
          return { error: "Сначала загрузи фото через студию" }
        }
        const imageId = body.imageUrl.split("/").pop() ?? ""
        const [image] = await db
          .select()
          .from(schema.studioImages)
          .where(
            and(eq(schema.studioImages.id, imageId), eq(schema.studioImages.workspaceId, ws.id)),
          )
          .limit(1)
        if (!image) {
          set.status = 400
          return { error: "Фото не найдено" }
        }
        imageUrl = body.imageUrl
      }

      const durationSec =
        body.duration && model.durations.includes(body.duration) ? Number(body.duration) : null
      const aspectRatio =
        body.aspectRatio && model.aspectRatios.includes(body.aspectRatio) ? body.aspectRatio : null
      const negativePrompt = model.supportsNegative ? body.negativePrompt?.trim() || null : null

      const [job] = await db
        .insert(schema.studioJobs)
        .values({
          workspaceId: ws.id,
          kind: model.kind,
          model: model.id,
          prompt,
          negativePrompt,
          aspectRatio,
          durationSec,
          imageUrl,
        })
        .returning()

      const payload = studioJobPayload.parse({ jobId: job.id })
      await getQueue(QUEUE.video).add("generate", payload, { jobId: job.id })

      return job
    },
    {
      auth: true,
      body: t.Object({
        model: t.String({ default: DEFAULT_STUDIO_MODEL }),
        prompt: t.String({ maxLength: 2000 }),
        imageUrl: t.Optional(t.String({ maxLength: 2048 })),
        duration: t.Optional(t.String({ maxLength: 8 })),
        aspectRatio: t.Optional(t.String({ maxLength: 8 })),
        negativePrompt: t.Optional(t.String({ maxLength: 500 })),
      }),
    },
  )

  // GET /studio/jobs — история генераций воркспейса.
  .get(
    "/jobs",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return db
        .select()
        .from(schema.studioJobs)
        .where(eq(schema.studioJobs.workspaceId, ws.id))
        .orderBy(desc(schema.studioJobs.createdAt))
        .limit(50)
    },
    { auth: true },
  )

  .onError(({ code, error, set }) => {
    if (error instanceof StudioProviderError) {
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
