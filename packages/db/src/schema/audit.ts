import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { user } from "./auth"
import { workspaces } from "./workspaces"

/* ── Ops: audit logs ──────────────────────────────── */

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Nullable + set null, как у support_messages ниже и ровно по той же
    // причине: платформенные действия (бан, удаление пользователя) не
    // принадлежат воркспейсу и обязаны пережить его удаление. С notNull +
    // cascade запись «пользователь удалён» уносил тот же каскад, который её и
    // породил, — журнал терял ровно самое важное событие.
    workspaceId: text("workspace_id").references(() => workspaces.id, {
      onDelete: "set null",
    }),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    payloadJson: text("payload_json"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("audit_logs_workspace_idx").on(t.workspaceId)],
)

export type AuditLog = typeof auditLogs.$inferSelect

/* ── Ops: обращения владельцев к разработчику («написать разработчику») ── */

export const supportMessages = pgTable(
  "support_messages",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // set null, а не cascade: обращение — сигнал разработчику, оно должно
    // пережить удаление воркспейса или аккаунта, из которого его отправили.
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    text: text("text").notNull(),
    status: text("status").notNull().default("new"), // new | read | replied
    // Ответ разработчика: показывается автору в той же карточке настроек.
    reply: text("reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("support_messages_status_idx").on(t.status)],
)

export type SupportMessage = typeof supportMessages.$inferSelect

/* ── Ops: ошибки платформы (API и воркеры очередей) для Developer-консоли ── */

export const platformErrors = pgTable(
  "platform_errors",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    source: text("source").notNull(), // api | queue
    route: text("route"),
    message: text("message").notNull(),
    stack: text("stack"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("platform_errors_created_idx").on(t.createdAt)],
)

export type PlatformError = typeof platformErrors.$inferSelect
