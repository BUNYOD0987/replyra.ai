import { boolean, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { workspaces } from "./workspaces"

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
    /**
     * Чат, куда бот шлёт владельцу карточки новых клиентов. Обычно личный чат
     * владельца с этим же ботом. Пусто — уведомления выключены.
     */
    notifyChatId: text("notify_chat_id"),
    webhookSecret: text("webhook_secret").notNull(),
    status: text("status").default("active").notNull(),
  },
  (t) => [index("telegram_bots_workspace_idx").on(t.workspaceId)],
)

/* ── Channels: telegram business accounts ─────────── */

/**
 * Бот, подключённый к бизнес-аккаунту владельца (Telegram Business, нужен
 * Premium): клиенты пишут в обычный аккаунт магазина, а отвечает этот бот от
 * его имени. Официальный путь — в отличие от MTProto ниже, сессию аккаунта мы
 * не храним и бана за «неофициальный клиент» не бывает.
 *
 * Строку присылает сам Telegram апдейтом `business_connection`, когда владелец
 * добавляет бота в «Настройки → Telegram для бизнеса → Чат-боты», и ещё раз —
 * когда меняет права или отключает. `id` — идентификатор подключения от
 * Telegram, его же передаём в sendMessage(business_connection_id).
 */
export const telegramBusinessConnections = pgTable(
  "telegram_business_connections",
  {
    id: text("id").primaryKey(),
    botId: text("bot_id")
      .notNull()
      .references(() => telegramBots.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Telegram user id владельца бизнес-аккаунта: его сообщения — не вопросы клиента. */
    ownerUserId: text("owner_user_id").notNull(),
    ownerUsername: text("owner_username"),
    ownerName: text("owner_name"),
    /** Владелец разрешил боту отвечать (rights.can_reply). Без него отвечать нечем. */
    canReply: boolean("can_reply").default(false).notNull(),
    isEnabled: boolean("is_enabled").default(true).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("telegram_business_connections_bot_idx").on(t.botId)],
)

/* ── Channels: telegram user accounts (MTProto) ────── */

/**
 * A customer's PERSONAL Telegram account, driven over MTProto so the agent can
 * answer from the number their customers already write to — businesses here
 * sell from personal accounts, not from @bots.
 *
 * This is categorically more dangerous than `telegram_bots` and is modelled
 * accordingly:
 *
 * - `sessionEncrypted` is a full account session. Whoever holds it can read
 *   every chat the person has — family, banks, competitors — and send as them.
 *   It is AES-256-GCM at rest, same as bot tokens, and must never be logged.
 * - There is deliberately NO column for the 2FA cloud password. Completing a
 *   login on a 2FA-protected account requires it, but only once, in memory,
 *   to derive the session. Persisting it would hand over the account itself,
 *   not just a revocable session.
 * - `status` goes to "revoked" when Telegram kills the session (the user ends
 *   it from Settings → Devices, which they can do at any time, or Telegram
 *   bans the session). Reconnect loops must respect that and stop.
 */
export const telegramAccounts = pgTable(
  "telegram_accounts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentId: text("agent_id").references(() => agents.id, { onDelete: "set null" }),
    /** E.164, as given at login. Shown in the UI so the owner knows what is connected. */
    phone: text("phone").notNull(),
    /** Telegram user id of the connected account. */
    tgUserId: text("tg_user_id"),
    tgUsername: text("tg_username"),
    /** GramJS StringSession, AES-256-GCM. Full account access — never log. */
    sessionEncrypted: text("session_encrypted").notNull(),
    /** active | revoked | error */
    status: text("status").default("active").notNull(),
    lastError: text("last_error"),
    /**
     * Отвечать ли людям из контактов владельца. По умолчанию нет: в личный
     * номер пишут родные и друзья, и их сообщения не должны попадать ни в
     * систему, ни к модели.
     */
    replyToContacts: boolean("reply_to_contacts").default(false).notNull(),
    connectedAt: timestamp("connected_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("telegram_accounts_workspace_idx").on(t.workspaceId),
    uniqueIndex("telegram_accounts_ws_phone_unique").on(t.workspaceId, t.phone),
  ],
)

/**
 * Outbound send ledger — one row per successfully delivered Telegram message,
 * keyed by the BullMQ job id (`tg-out:<jobId>`). A retry that finds its row
 * here must NOT resend (telegram-outbound.worker.ts).
 */
export const telegramOutboundSends = pgTable("telegram_outbound_sends", {
  jobId: text("job_id").primaryKey(),
  conversationId: text("conversation_id"),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
})

export type TelegramBot = typeof telegramBots.$inferSelect
export type TelegramBusinessConnection = typeof telegramBusinessConnections.$inferSelect
export type TelegramAccount = typeof telegramAccounts.$inferSelect
export type TelegramOutboundSend = typeof telegramOutboundSends.$inferSelect
