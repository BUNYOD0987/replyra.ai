import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";
import { agents } from "./agents";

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
    igUsername: text("ig_username"),
    // Facebook Page the IG account is tied to; Send API calls go through it.
    pageId: text("page_id").notNull(),
    // AES-256-GCM Page Access Token (long-lived), via shared encryptSecret.
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    // Random per-account token echoed back during Meta webhook verification.
    verifyToken: text("verify_token").notNull(),
    status: text("status").default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    // One IG account per workspace — a second workspace may connect the same
    // IG account, but not the same workspace twice.
    uniqueIndex("instagram_accounts_ws_ig_unique").on(
      t.workspaceId,
      t.igUserId,
    ),
  ],
);

export type InstagramAccount = typeof instagramAccounts.$inferSelect;
