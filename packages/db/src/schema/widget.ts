import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { workspaces } from "./workspaces"

/* ── Channel: website chat widget ─────────────────── */

/**
 * A chat bubble the customer pastes onto their own site with one script tag.
 *
 * This is the only channel with no platform in front of it: the request comes
 * straight from a stranger's browser, so the row carries its own access rules
 * rather than borrowing the session's.
 *
 * - `publicKey` is meant to be readable by anyone — it is printed in the page
 *   source. It identifies the widget; it authorises nothing on its own.
 * - `allowedOrigins` is what actually limits use. Empty means "any site",
 *   which is right for a first install and wrong for production, so the UI
 *   says so out loud rather than silently defaulting to open.
 * - Deleting the row must kill the widget instantly, which is why lookups go
 *   through this table on every message rather than caching the key.
 */
export const widgets = pgTable(
  "widgets",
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
    /** Public, embedded in the page source. Not a secret. */
    publicKey: text("public_key").notNull().unique(),
    /** Comma-separated origins ("https://shop.uz,https://www.shop.uz"). Empty = any. */
    allowedOrigins: text("allowed_origins").default("").notNull(),
    /** First line the bubble shows before the visitor types anything. */
    greeting: text("greeting").default("").notNull(),
    /** Accent colour of the bubble, as a CSS colour string. */
    accentColor: text("accent_color").default("#d8a13a").notNull(),
    title: text("title").default("").notNull(),
    status: text("status").default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("widgets_workspace_idx").on(t.workspaceId),
    index("widgets_agent_idx").on(t.agentId),
  ],
)

export type Widget = typeof widgets.$inferSelect
