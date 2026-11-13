import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Склад: 1С ─────────────────────────────────────────────────── */

/**
 * Подключение базы 1С к воркспейсу (стандартный интерфейс OData).
 *
 * В отличие от BILLZ и МойСклад, у 1С нет общего адреса: владелец указывает
 * адрес своей опубликованной базы и пользователя 1С с правом чтения. Адрес и
 * логин — не секреты и хранятся открыто (кабинет показывает их владельцу);
 * пароль — AES-256-GCM.
 *
 * `configJson` — что нашли в этой базе при подключении (регистр остатков и
 * поле количества, регистр цен): названия зависят от конфигурации, и искать
 * их заново на каждое сообщение клиента было бы дорого.
 * `priceTypesJson` — виды цен базы для выбора в кабинете; `priceTypeKey` —
 * выбранный. Пока вид цен не однозначен, агент цену не называет.
 */
export const onecConnections = pgTable(
  "onec_connections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Адрес опубликованной базы без хвоста /odata/…; только https. */
    baseUrl: text("base_url").notNull(),
    login: text("login").notNull(),
    /** Пароль пользователя 1С, AES-256-GCM. Никогда не покидает сервер. */
    passwordEncrypted: text("password_encrypted").notNull(),
    configJson: text("config_json").notNull(),
    priceTypesJson: text("price_types_json").default("[]").notNull(),
    priceTypeKey: text("price_type_key"),
    /** active | error */
    status: text("status").default("active").notNull(),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("onec_connections_workspace_unique").on(t.workspaceId)],
)

export type OnecConnection = typeof onecConnections.$inferSelect
