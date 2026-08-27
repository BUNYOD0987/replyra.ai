import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Billing ──────────────────────────────────────── */

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    plan: text("plan").notNull(), // free | start | lite | pro | business | enterprise
    status: text("status").default("active").notNull(),
    messageQuota: integer("message_quota").default(0).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }),
  },
  (t) => [index("subscriptions_workspace_idx").on(t.workspaceId)],
)

export const checkoutSessions = pgTable(
  "checkout_sessions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    planId: text("plan_id").notNull(), // pro | business (paid plans only)
    provider: text("provider").notNull(), // click | payme
    amount: integer("amount").notNull(), // in tiyin (1/100 UZS) — period total, discount applied
    periodMonths: integer("period_months").default(1).notNull(), // 1 | 3 | 12
    status: text("status").default("pending").notNull(), // pending | consumed
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("checkout_sessions_lookup_idx").on(t.workspaceId, t.planId, t.provider, t.status)],
)

export const payments = pgTable(
  "payments",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // click | payme
    amount: integer("amount").notNull(), // in tiyin (1/100 UZS)
    currency: text("currency").default("UZS").notNull(),
    status: text("status").default("created").notNull(), // created | performed | cancelled
    externalId: text("external_id"),
    externalTime: timestamp("external_time", { withTimezone: true }),
    metaJson: text("meta_json"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("payments_workspace_idx").on(t.workspaceId),
    index("payments_provider_external_idx").on(t.provider, t.externalId),
  ],
)

export const usageEvents = pgTable(
  "usage_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // message | embedding | ingestion
    qty: integer("qty").default(1).notNull(),
    metaJson: text("meta_json"),
    /** Idempotency key (e.g. `tg-in:<jobId>`) — dedupes queue-job retries. */
    dedupeKey: text("dedupe_key").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("usage_events_workspace_created_idx").on(t.workspaceId, t.createdAt)],
)

export type Subscription = typeof subscriptions.$inferSelect
export type CheckoutSession = typeof checkoutSessions.$inferSelect
export type Payment = typeof payments.$inferSelect
export type UsageEvent = typeof usageEvents.$inferSelect
