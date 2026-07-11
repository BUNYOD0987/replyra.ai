import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";
import { agents } from "./agents";

/* ── CRM: Bitrix24 connections ─────────────────────────────────── */

export const bitrix24Connections = pgTable(
  "bitrix24_connections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    // Bound agent (optional) — leads are created in the context of this agent.
    agentId: text("agent_id").references(() => agents.id, {
      onDelete: "set null",
    }),
    // Human-readable portal, e.g. "https://mycompany.bitrix24.ru" — UI only.
    portalUrl: text("portal_url").notNull(),
    // Full inbound-webhook URL including the secret code, AES-256-GCM encrypted.
    // e.g. https://mycompany.bitrix24.ru/rest/1/ABC123/
    webhookUrlEncrypted: text("webhook_url_encrypted").notNull(),
    status: text("status").default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    // One Bitrix24 portal per workspace (single-portal mode for now).
    uniqueIndex("bitrix24_connections_ws_unique").on(t.workspaceId),
  ],
);

export type Bitrix24Connection = typeof bitrix24Connections.$inferSelect;
