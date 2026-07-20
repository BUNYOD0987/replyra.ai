import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { workspaces } from "./workspaces"

/* ── CRM: amoCRM connections ───────────────────────────────────── */

/**
 * An amoCRM account bound to a workspace.
 *
 * Auth is a LONG-LIVED TOKEN, not OAuth. amoCRM has supported these since
 * February 2024: the owner generates one in their own account settings (Keys →
 * Generate token, valid up to five years) and pastes it here. That keeps the
 * shape identical to the Bitrix24 integration — paste one credential, done —
 * with no OAuth app to register, no review to pass, and no refresh cycle to
 * get wrong at 3 a.m. when the refresh token silently expires.
 *
 * The subdomain is stored separately and in plain text because it is not a
 * secret: it is the customer's own account address and the UI shows it back to
 * them. The token is the credential and is AES-256-GCM at rest, like every
 * other channel secret.
 */
export const amocrmConnections = pgTable(
  "amocrm_connections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentId: text("agent_id").references(() => agents.id, { onDelete: "set null" }),
    /** Account address, e.g. "mycompany" in mycompany.amocrm.ru. Not a secret. */
    subdomain: text("subdomain").notNull(),
    /** Host suffix — amocrm.ru (CIS) or kommo.com (international). */
    domain: text("domain").default("amocrm.ru").notNull(),
    /** Long-lived access token, AES-256-GCM. Never leaves the server. */
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    status: text("status").default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("amocrm_connections_ws_unique").on(t.workspaceId)],
)

export type AmocrmConnection = typeof amocrmConnections.$inferSelect
