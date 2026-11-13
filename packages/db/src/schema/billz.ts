import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Склад: BILLZ ──────────────────────────────────────────────── */

/**
 * Подключение BILLZ к воркспейсу: агент в разговоре называет цену и остаток
 * товара по данным магазина на эту минуту.
 *
 * Владелец вставляет ключ интеграции (BILLZ → Настройки → Компания → Ключи
 * интеграции). Ключ — секрет уровня пароля: хранится AES-256-GCM, как токены
 * остальных каналов, и никогда не уходит в браузер.
 *
 * Токен доступа — кэш: BILLZ выдаёт его по ключу на 15 суток, и входить на
 * каждое сообщение нельзя (лимит — два запроса в секунду на интеграцию).
 * Истёк или отозван — получаем новый по ключу.
 *
 * Одно подключение на воркспейс: у магазина один каталог.
 */
export const billzConnections = pgTable(
  "billz_connections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Ключ интеграции, AES-256-GCM. Никогда не покидает сервер. */
    secretKeyEncrypted: text("secret_key_encrypted").notNull(),
    /** Кэш токена доступа, AES-256-GCM; null — ещё не входили или сброшен. */
    accessTokenEncrypted: text("access_token_encrypted"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    /** active | error — error ставится, когда BILLZ перестал принимать ключ. */
    status: text("status").default("active").notNull(),
    /** Код последнего отказа (invalid_key, forbidden) — кабинет объяснит его. */
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("billz_connections_workspace_unique").on(t.workspaceId)],
)

export type BillzConnection = typeof billzConnections.$inferSelect
