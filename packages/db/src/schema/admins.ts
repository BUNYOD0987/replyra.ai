import { pgTable, text, timestamp } from "drizzle-orm/pg-core"

/* ── Ops: платформенные админы поддержки (уровень ниже developer) ──
 * Кто в этой таблице — видит обращения и пользователей (чтение), но не
 * деньги/аудит/тарифы/очереди. Developer (ADMIN_EMAILS) управляет списком. */
export const platformAdmins = pgTable("platform_admins", {
  // email в нижнем регистре — как ключ доступа, ровно как ADMIN_EMAILS.
  email: text("email").primaryKey(),
  grantedBy: text("granted_by").notNull(), // email developer'а, кто выдал
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

export type PlatformAdmin = typeof platformAdmins.$inferSelect
