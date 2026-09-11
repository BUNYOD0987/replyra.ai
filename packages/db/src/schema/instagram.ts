import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { workspaces } from "./workspaces"

/* ── Channels: instagram accounts (Meta Graph API) ──────────────── */

export const instagramAccounts = pgTable(
  "instagram_accounts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentId: text("agent_id").references(() => agents.id, {
      onDelete: "set null",
    }),
    // The IG business account id — Meta uses it as the recipient id when a
    // customer DMs the account, and as the routing key in the global webhook.
    igUserId: text("ig_user_id").notNull(),
    // App-scoped id из обмена кода при входе через Instagram — под ним Meta
    // присылает deauthorize и запрос на удаление данных; вебхуки же адресуют
    // аккаунт профессиональным id выше. Пусто у входа через Facebook.
    igAppUserId: text("ig_app_user_id"),
    igUsername: text("ig_username"),
    // Facebook Page the IG account is tied to (вход через Facebook): Send API
    // идёт через неё. Пусто — аккаунт подключён входом через Instagram, без
    // страницы: у магазинов в Узбекистане её часто просто нет.
    pageId: text("page_id"),
    // AES-256-GCM: Page Access Token (Facebook) или Instagram User token.
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    // Срок токена входа через Instagram (~60 дней). Воркер продлевает его
    // заранее; у Page-токена срока нет — поле пустое.
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    // Random per-account token echoed back during Meta webhook verification.
    verifyToken: text("verify_token").notNull(),
    status: text("status").default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    // One IG account per workspace — a second workspace may connect the same
    // IG account, but not the same workspace twice.
    uniqueIndex("instagram_accounts_ws_ig_unique").on(t.workspaceId, t.igUserId),
  ],
)

/**
 * Outbound send ledger — one row per successfully delivered Instagram message
 * chunk, keyed by the BullMQ job id (`ig-out:<jobId>[:<chunk>]`). A retry that
 * finds its row here must NOT resend (instagram-outbound.worker.ts).
 */
export const instagramOutboundSends = pgTable("instagram_outbound_sends", {
  jobId: text("job_id").primaryKey(),
  conversationId: text("conversation_id"),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
})

export type InstagramAccount = typeof instagramAccounts.$inferSelect
export type InstagramOutboundSend = typeof instagramOutboundSends.$inferSelect
