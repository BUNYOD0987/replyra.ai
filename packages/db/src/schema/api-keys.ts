import { boolean, index, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/**
 * Ключи Developer API (POST /api/v1/chat/completions).
 *
 * Полный ключ показываем один раз при создании и храним только SHA-256:
 * утечка базы не выдаёт чужие ключи. key_prefix — первые символы, чтобы
 * владелец различал ключи в списке. Отзыв — отметкой времени: ключ остаётся
 * в списке серым, история использования не теряется.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    keyPrefix: text("key_prefix").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("api_keys_workspace_idx").on(t.workspaceId)],
)

export type ApiKey = typeof apiKeys.$inferSelect
