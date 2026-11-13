import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Диалоги: шаблоны ответов оператора ────────────────────────── */

/** Сколько шаблонов может завести один воркспейс. Список выбирают глазами в
 *  окне над полем ответа — больше трёх десятков там уже не найти нужный. */
export const REPLY_TEMPLATE_LIMIT = 30
/** Потолки текста: название — строка в списке, текст — одно сообщение клиенту. */
export const REPLY_TEMPLATE_TITLE_MAX = 60
export const REPLY_TEMPLATE_TEXT_MAX = 2000

/**
 * Готовые ответы, которые владелец вставляет в диалог одним нажатием, когда
 * отвечает клиенту сам: адрес и часы работы, реквизиты для оплаты, «сейчас
 * уточню и вернусь». Агенту они не видны и на его ответы не влияют — это
 * инструмент человека, а не знания бота (для знаний есть база знаний).
 */
export const replyTemplates = pgTable(
  "reply_templates",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Короткое название для списка: «Адрес», «Реквизиты». */
    title: text("title").notNull(),
    /** Текст, который уйдёт клиенту. */
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("reply_templates_workspace_created_idx").on(t.workspaceId, t.createdAt)],
)

export type ReplyTemplate = typeof replyTemplates.$inferSelect
