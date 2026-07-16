import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { workspaces } from "./workspaces"

/* ── Product: conversations & messages (§3) ───────── */

export const conversations = pgTable("conversations", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  agentId: text("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(), // web | telegram | instagram | whatsapp
  externalChatId: text("external_chat_id"),
  contactName: text("contact_name"),
  status: text("status").default("active").notNull(),
  // Bitrix24 lead id once the conversation has been synced to CRM. Doubles as
  // an idempotency guard: sync only fires when this is null.
  crmLeadId: text("crm_lead_id"),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).defaultNow().notNull(),
})

export const messages = pgTable("messages", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  partsJson: text("parts_json").notNull(), // UIMessage parts (AI SDK v7)
  tokensIn: integer("tokens_in").default(0).notNull(),
  tokensOut: integer("tokens_out").default(0).notNull(),
  /**
   * Idempotency key (e.g. `tg-in:<jobId>:user`) — dedupes queue-job retries.
   * Nullable: non-queue writers (web chat) omit it. A duplicate insert is a
   * no-op via ON CONFLICT (dedupe_key) DO NOTHING.
   */
  dedupeKey: text("dedupe_key").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

/* ── Legacy chat_messages (kept for backward compat; unused in code) ── */

export const chatMessages = pgTable("chat_messages", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  agentId: text("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

export type Conversation = typeof conversations.$inferSelect
export type Message = typeof messages.$inferSelect
export type ChatMessage = typeof chatMessages.$inferSelect
