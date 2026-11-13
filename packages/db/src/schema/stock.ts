import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Склад: журнал проверок ────────────────────────────────────── */

/**
 * Сколько дней хранится журнал проверок. Самая длинная сводка на странице
 * «Склад» — за 90 дней; старше этого строки никто не читает, и ночная задача
 * воркера их удаляет (apps/queue: services/prune).
 */
export const STOCK_LOOKUP_RETENTION_DAYS = 90

/**
 * Каждая проверка товара, которую агент сделал в складской системе магазина
 * (BILLZ, МойСклад, 1С) во время разговора с клиентом.
 *
 * Зачем хранить. Склад подключается один раз, и дальше владелец не видел
 * ничего: отвечает ли система, что спрашивают клиенты, чего не нашлось.
 * Отозванный ключ был заметен только по тому, что агент стал говорить
 * «уточню у коллеги». По журналу страница «Склад» показывает и здоровье
 * подключения, и спрос: что спрашивают чаще всего, что спрашивали, а его нет
 * в наличии, и что не нашлось в каталоге вовсе.
 *
 * Хранится первый (самый близкий к запросу) товар ответа, а не весь ответ:
 * этого хватает для всех сводок, а строка остаётся маленькой. Записи старше
 * STOCK_LOOKUP_RETENTION_DAYS чистит ночная задача воркера.
 */
export const stockLookups = pgTable(
  "stock_lookups",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** billz | moysklad | onec */
    provider: text("provider").notNull(),
    /** Что агент искал — название, артикул или штрихкод со слов клиента. */
    query: text("query").notNull(),
    /** found | not_found | error (система не ответила или отказала). */
    outcome: text("outcome").notNull(),
    /** Код отказа при outcome = error: unavailable, rate_limited, invalid_key… */
    errorCode: text("error_code"),
    foundCount: integer("found_count").default(0).notNull(),
    /** Первый найденный товар. */
    topName: text("top_name"),
    /** Его общий остаток по магазинам; null — система остаток не сообщила. */
    topStock: doublePrecision("top_stock"),
    topPrice: doublePrecision("top_price"),
    topCurrency: text("top_currency"),
    /**
     * Есть ли что продать среди найденного: in — хотя бы у одного товара
     * остаток больше нуля; out — остаток известен и везде ноль; unknown —
     * система остатков не сообщила. null — ничего не найдено.
     */
    availability: text("availability"),
    durationMs: integer("duration_ms").default(0).notNull(),
    /**
     * Проверка из песочницы — её сделал сам владелец, а не клиент. Здоровье
     * подключения такие проверки показывают честно, а в спрос («что
     * спрашивают», «чего нет в наличии») не идут: пять проверок владельца
     * выглядели бы как пять покупателей.
     */
    sandbox: boolean("sandbox").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("stock_lookups_workspace_created_idx").on(t.workspaceId, t.createdAt)],
)

export type StockLookupRow = typeof stockLookups.$inferSelect
