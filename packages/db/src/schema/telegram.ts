import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";
import { agents } from "./agents";

/* ── Channels: telegram bots ──────────────────────── */

export const telegramBots = pgTable(
  "telegram_bots",
  {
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
  },
  (t) => [index("telegram_bots_workspace_idx").on(t.workspaceId)],
);

/**
 * Outbound send ledger — one row per successfully delivered Telegram message,
 * keyed by the BullMQ job id (`tg-out:<jobId>`). A retry that finds its row
 * here must NOT resend (telegram-outbound.worker.ts).
 */
export const telegramOutboundSends = pgTable("telegram_outbound_sends", {
  jobId: text("job_id").primaryKey(),
  conversationId: text("conversation_id"),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
});

export type TelegramBot = typeof telegramBots.$inferSelect;
export type TelegramOutboundSend = typeof telegramOutboundSends.$inferSelect;
