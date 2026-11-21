import { boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { workspaces } from "./workspaces"

/**
 * Пользовательские инструменты агента — HTTP-вебхуки.
 *
 * Zowy продаёт это как «агент может заглянуть в Google Sheets, ваш CRM и любой
 * HTTP-webhook». У нас то же самое: владелец описывает внешний эндпоинт, модель
 * сама решает, когда его позвать, и передаёт параметры по JSON Schema, которую
 * владелец задал (или свободную форму, если не задал).
 *
 * Сборка инструментов — buildTools (packages/ai/src/tools/index.ts), исполнение
 * — tools/webhook.ts. Имя инструмента становится именем функции модели, поэтому
 * оно ограничено [a-zA-Z0-9_-], см. services/agent-tools.ts.
 */
export const agentTools = pgTable(
  "agent_tools",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    /** Имя инструмента для модели: латиница/цифры/подчёркивание/дефис. */
    name: text("name").notNull(),
    /** Что делает инструмент — модель читает это, чтобы решить, когда звать. */
    description: text("description").notNull(),
    method: text("method").default("POST").notNull(),
    url: text("url").notNull(),
    /** Заголовки запроса (JSON-объект строк) — токены авторизации владельца. */
    headersJson: text("headers_json"),
    /** JSON Schema параметров, которые модель собирает (JSON-объект). */
    parametersJson: text("parameters_json"),
    enabled: boolean("enabled").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("agent_tools_agent_idx").on(t.agentId)],
)

export type AgentTool = typeof agentTools.$inferSelect
