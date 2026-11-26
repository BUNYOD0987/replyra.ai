import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/**
 * AI Studio — генерация видео из фото товара (Kie.ai → Kling/Seedance).
 *
 * Architecture:
 * - `video_images` — исходное фото, загруженное из кабинета. Байты лежат в БД
 *   (как у knowledge-источников: контейнеры не делят диск), а наружу картинка
 *   отдаётся по негадаемому UUID — публичный URL нужен внешнему провайдеру.
 * - `video_jobs` — одна строка на генерацию. Статусы: queued → running →
 *   done | failed. Воркер создаёт задачу у провайдера, поллит её и пишет
 *   готовый URL обратно.
 * - Провайдер хранит результат 14 дней, поэтому в UI есть кнопка «скачать»,
 *   а колонка expiresAt честно показывает, когда ссылка умрёт.
 */

export const videoImages = pgTable(
  "video_images",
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
  (t) => [index("video_images_workspace_idx").on(t.workspaceId)],
)

export type VideoImage = typeof videoImages.$inferSelect

export const videoJobs = pgTable(
  "video_jobs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** queued → running → done | failed | canceled. */
    status: text("status").default("queued").notNull(),
    /** Сейчас "kie"; слой провайдера один, меняется переменной окружения. */
    provider: text("provider").default("kie").notNull(),
    /** Модель провайдера, напр. "kling-2.6/image-to-video". */
    model: text("model").notNull(),
    prompt: text("prompt").notNull(),
    /** Длительность клипа в секундах (5 / 10). */
    durationSec: integer("duration_sec").default(5).notNull(),
    /** Публичный URL исходного фото (из videoImages или внешний). */
    imageUrl: text("image_url").notNull(),
    /** ID задачи у провайдера. */
    taskId: text("task_id"),
    /** Готовый ролик (URL провайдера, живёт ~14 дней). */
    videoUrl: text("video_url"),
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
    index("video_jobs_workspace_idx").on(t.workspaceId),
    index("video_jobs_task_idx").on(t.taskId),
  ],
)

export type VideoJob = typeof videoJobs.$inferSelect
