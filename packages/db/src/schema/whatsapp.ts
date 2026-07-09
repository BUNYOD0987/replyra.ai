import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";
import { agents } from "./agents";

/* ── Channels: whatsapp accounts (Meta Cloud API) ──────────────── */

export const whatsappAccounts = pgTable(
  "whatsapp_accounts",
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
    // The phone number id Meta assigns — used as the routing key in the global
    // webhook (metadata.phone_number_id) AND as the Send API path segment.
    wabaPhoneNumberId: text("waba_phone_number_id").notNull(),
    // Human-readable number, e.g. "+998901234567" — UI only.
    displayPhoneNumber: text("display_phone_number"),
    // WhatsApp Business Account id (parent of the phone number).
    wabaId: text("waba_id"),
    // AES-256-GCM access token (system user / permanent), via shared encryptSecret.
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
    // One WhatsApp number per workspace — a second workspace may connect the
    // same number, but not the same workspace twice.
    uniqueIndex("whatsapp_accounts_ws_phone_unique").on(
      t.workspaceId,
      t.wabaPhoneNumberId,
    ),
  ],
);

export type WhatsappAccount = typeof whatsappAccounts.$inferSelect;
