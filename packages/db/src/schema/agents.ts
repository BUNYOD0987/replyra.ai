import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Product: agents ──────────────────────────────── */

export const agents = pgTable(
  "agents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    language: text("language").default("uz").notNull(),
    voice: text("voice"),
    tone: text("tone").default("friendly").notNull(),
    model: text("model"),
    systemPrompt: text("system_prompt"),
    temperature: integer("temperature").default(70).notNull(),
    /**
     * Сколько секунд ждать после сообщения клиента, прежде чем отвечать: если
     * за это время он дописал ещё, агент отвечает на всё разом. 0 — не ждать.
     * Действует в Telegram (services/telegram-burst в очереди).
     */
    replyDelaySec: integer("reply_delay_sec").default(4).notNull(),
    /**
     * График работы магазина, JSON: {"open":"09:00","close":"21:00","closedDays":[0]}.
     * Вне графика агент признаёт в ответе, что магазин закрыт, но всё равно
     * отвечает (см. packages/ai/src/hours.ts). null — график не задан.
     */
    hoursJson: text("hours_json"),
    status: text("status").default("draft").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("agents_workspace_idx").on(t.workspaceId)],
)

export type Agent = typeof agents.$inferSelect
