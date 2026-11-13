import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Склад: МойСклад ───────────────────────────────────────────── */

/**
 * Подключение МойСклад к воркспейсу: агент в разговоре называет цену и остаток
 * товара на эту минуту. Устроено как подключение BILLZ (schema/billz.ts), с
 * одним отличием: у МойСклад владелец вставляет сразу токен доступа, обменивать
 * его не на что и кэшировать нечего.
 *
 * Валюта аккаунта запоминается при подключении: в отчёте об остатках её нет,
 * а без неё агент назвал бы сумы рублями.
 */
export const moyskladConnections = pgTable(
  "moysklad_connections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Токен доступа к JSON API, AES-256-GCM. Никогда не покидает сервер. */
    tokenEncrypted: text("token_encrypted").notNull(),
    /** Код валюты аккаунта (UZS, RUB) или её название; null — не удалось узнать. */
    currency: text("currency"),
    /** active | error — error ставится, когда МойСклад перестал принимать токен. */
    status: text("status").default("active").notNull(),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("moysklad_connections_workspace_unique").on(t.workspaceId)],
)

export type MoyskladConnection = typeof moyskladConnections.$inferSelect
