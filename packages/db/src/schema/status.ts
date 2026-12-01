import { date, integer, pgTable, timestamp } from "drizzle-orm/pg-core"

/* ── Статус платформы: дневной журнал аптайма ──────────────────── */

/**
 * Сколько дней хранится журнал аптайма. Страница статуса (/status) рисует
 * полосы ровно за этот срок, поэтому старше — мёртвый груз; ночная задача
 * воркера строки удаляет (apps/queue: services/prune).
 */
export const STATUS_RETENTION_DAYS = 90

/**
 * Аптайм платформы по дням, в разрезе компонентов.
 *
 * Кто пишет. Воркер: раз в минуту открывает сайт, /health API и скрипт
 * виджета тем же путём, что пользователь или владелец, и увеличивает счётчик
 * ok/fail за текущий день (Ташкент, UTC+5). Монитор живёт ВНЕ API: когда
 * API лежит, никто изнутри не запишет его простой — а воркер запишет.
 *
 * Нулевой день (ok = fail = 0) — «данных нет»: страница рисует серую полосу
 * и не учитывает день в проценте аптайма.
 */
export const statusDaily = pgTable("status_daily", {
  /** День по Ташкенту, 'YYYY-MM-DD'. */
  day: date("day").primaryKey(),
  webOk: integer("web_ok").default(0).notNull(),
  webFail: integer("web_fail").default(0).notNull(),
  apiOk: integer("api_ok").default(0).notNull(),
  apiFail: integer("api_fail").default(0).notNull(),
  /** /health ответил 200 И db:ok — иначе fail. */
  dbOk: integer("db_ok").default(0).notNull(),
  dbFail: integer("db_fail").default(0).notNull(),
  widgetOk: integer("widget_ok").default(0).notNull(),
  widgetFail: integer("widget_fail").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
})

export type StatusDaily = typeof statusDaily.$inferSelect
