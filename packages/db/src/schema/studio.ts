import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/**
 * AI Studio — генерация видео и изображений (Kie.ai → Kling / Grok /
 * Nano Banana / Seedream).
 *
 * Architecture:
 * - `studio_images` — исходное фото, загруженное из кабинета. Байты лежат в
 *   БД (как у knowledge-источников: контейнеры не делят диск), а наружу
 *   картинка отдаётся по негадаемому UUID — публичный URL нужен внешнему
 *   провайдеру.
 * - `studio_jobs` — одна строка на генерацию (видео или картинка, см. kind).
 *   Статусы: queued → running → done | failed. Воркер создаёт задачу у
 *   провайдера, поллит её и пишет готовый URL обратно.
 * - Провайдер хранит результат 14 дней, поэтому в UI есть кнопка «скачать»,
 *   а колонка expiresAt честно показывает, когда ссылка умрёт.
 */

export const studioImages = pgTable(
  "studio_images",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** MIME-тип картинки ("image/jpeg", "image/png", "image/webp"). */
    mime: text("mime").notNull(),
    /** Байты картинки в base64. */
    blobBase64: text("blob_base64").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("studio_images_workspace_idx").on(t.workspaceId)],
)

export type StudioImage = typeof studioImages.$inferSelect

export const studioJobs = pgTable(
  "studio_jobs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** "video" | "image" — что генерируем. */
    kind: text("kind").default("video").notNull(),
    /** queued → running → done | failed | canceled. */
    status: text("status").default("queued").notNull(),
    /** Сейчас "kie"; слой провайдера один, меняется переменной окружения. */
    provider: text("provider").default("kie").notNull(),
    /** Модель провайдера, напр. "kling-2.6/image-to-video". */
    model: text("model").notNull(),
    prompt: text("prompt").notNull(),
    /** Что исключить из сцены (Kling negative prompt). */
    negativePrompt: text("negative_prompt"),
    /** Соотношение сторон результата, если модель его поддерживает. */
    aspectRatio: text("aspect_ratio"),
    /** Длительность клипа в секундах (видео-модели). */
    durationSec: integer("duration_sec"),
    /** Публичный URL исходного фото (из studioImages), если модель его ест. */
    imageUrl: text("image_url"),
    /** ID задачи у провайдера. */
    taskId: text("task_id"),
    /** Готовый ролик или картинка (URL провайдера, живёт ~14 дней). */
    resultUrl: text("result_url"),
    /** Human-readable причина провала. */
    error: text("error"),
    /** Списанные провайдером кредиты, если он их отдал. */
    creditsCost: integer("credits_cost"),
    /** Когда ссылка провайдера перестанет работать (для UI). */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("studio_jobs_workspace_idx").on(t.workspaceId),
    index("studio_jobs_task_idx").on(t.taskId),
  ],
)

export type StudioJob = typeof studioJobs.$inferSelect
