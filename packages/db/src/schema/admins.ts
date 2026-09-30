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
