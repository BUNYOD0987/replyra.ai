import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { conversations } from "./chat"
import { workspaces } from "./workspaces"

/**
 * Отложенное сообщение клиенту: «забрать заказ», «скидка сгорает завтра».
 *
 * Владелец (или агент) ставит напоминание к диалогу — в время sendAt воркер
 * отправит текст через тот же исходящий канал Telegram, что и ответы оператора
 * (rate-limit и ретраи уже решены там). Отменить можно до отправки.
 */
export const reminders = pgTable(
  "reminders",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    /** Когда отправить. Прошло — воркер отправит при ближайшем прогоне. */
    sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
    /** pending → sent | cancelled */
    status: text("status").default("pending").notNull(),
    /**
     * Повтор: null — одноразовое; daily | weekly | monthly — после отправки
     * создаётся следующее такое же (см. reminder.worker.ts). Отмена текущего
     * ряда не мешает будущим: воркер создаёт следующий только из sent.
     */
    repeat: text("repeat"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [index("reminders_due_idx").on(t.status, t.sendAt)],
)
