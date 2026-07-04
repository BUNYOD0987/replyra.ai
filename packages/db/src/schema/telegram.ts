import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";
import { agents } from "./agents";

/* ── Channels: telegram bots ──────────────────────── */

export const telegramBots = pgTable("telegram_bots", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  agentId: text("agent_id").references(() => agents.id, { onDelete: "set null" }),
  botTokenEncrypted: text("bot_token_encrypted").notNull(), // AES-256-GCM
  botUsername: text("bot_username"),
  webhookSecret: text("webhook_secret").notNull(),
  status: text("status").default("active").notNull(),
});

export type TelegramBot = typeof telegramBots.$inferSelect;
