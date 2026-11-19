import { pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { user } from "./auth"

/* ── Ops: платформенные админы поддержки (уровень ниже developer) ──
 * Кто в этой таблице — видит обращения и пользователей (чтение), но не
 * деньги/аудит/тарифы/очереди. Developer (ADMIN_EMAILS) управляет списком. */
export const platformAdmins = pgTable("platform_admins", {
  // Роль — у аккаунта, а не у строки email. Раньше ключом был email, и после
  // удаления аккаунта запись оставалась: права admin получал любой, кто снова
  // регистрировался на освободившийся адрес. Каскад уносит роль вместе с
  // аккаунтом, а новый аккаунт на тот же адрес — это другой id.
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  grantedBy: text("granted_by").notNull(), // email developer'а, кто выдал
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

export type PlatformAdmin = typeof platformAdmins.$inferSelect

/**
 * Telegram-чаты владельцев платформы, куда бот-продавец шлёт уведомления:
 * новая регистрация, новая заявка на тариф.
 *
 * Без этого владелец не узнавал о людях, которые пришли: первая живая
 * регистрация (02.09) пролежала незамеченной шесть дней. Соло-основателю
 * самый сильный ход — написать человеку лично, пока тот ещё на сайте.
 *
 * Привязка в два шага: консоль создаёт строку с одноразовым linkCode и даёт
 * ссылку t.me/<бот>?start=staff_<code>; воркер, получив этот /start от
 * бота-продавца, записывает chatId и гасит код. Чат не вводится руками —
 * его номер знает только Telegram.
 */
export const staffTelegramChats = pgTable("staff_telegram_chats", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  linkCode: text("link_code").unique(), // одноразовый, пока чат не привязан
  chatId: text("chat_id").unique(), // появляется после /start staff_<code>
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  linkedAt: timestamp("linked_at", { withTimezone: true }),
})

export type StaffTelegramChat = typeof staffTelegramChats.$inferSelect

/**
 * Приглашение на регистрацию, пока она закрыта (SIGNUPS_CLOSED).
 *
 * Регистрация закрыта для всех, и даже клиент, с которым договорились в
 * Telegram, не мог создать аккаунт. Одноразовая ссылка /signup?invite=<code>
 * пропускает ровно одну регистрацию; если указан email — только на него.
 */
export const signupInvites = pgTable("signup_invites", {
  code: text("code").primaryKey(),
  /** Кому выдали — подпись для владельца («Магазин Barakat»), не проверяется. */
  note: text("note"),
  /** Если задан — зарегистрироваться можно только на этот адрес. */
  email: text("email"),
  createdBy: text("created_by").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  usedByUserId: text("used_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

export type SignupInvite = typeof signupInvites.$inferSelect
