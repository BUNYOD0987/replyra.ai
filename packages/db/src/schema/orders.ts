import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { conversations } from "./chat"
import { workspaces } from "./workspaces"

/**
 * Заказы и заявки, которые агент собрал в чате.
 *
 * Клиент пишет «хочу два платья, доставка на Чиланзар» — раньше это оставалось
 * строкой в переписке, и владелец должен был сам выудить её из диалога. Теперь
 * агент уточняет недостающее (что, сколько, телефон, адрес) и сохраняет заказ
 * отдельной записью: карточка в кабинете, уведомление владельцу.
 *
 * `items` — словами клиента, а не списком товаров с ценами: агент не знает
 * каталога как базы данных и не должен изображать, что посчитал сумму.
 */
export const orders = pgTable(
  "orders",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Диалог, в котором собран заказ. Удалили диалог — заказ остаётся. */
    conversationId: text("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    /** telegram | instagram | whatsapp | widget — откуда пришёл клиент. */
    channel: text("channel"),
    customerName: text("customer_name"),
    phone: text("phone"),
    /** Что и сколько — как сказал клиент. */
    items: text("items").notNull(),
    address: text("address"),
    comment: text("comment"),
    /** new | confirmed | done | cancelled */
    status: text("status").default("new").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("orders_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("orders_conversation_idx").on(t.conversationId),
  ],
)

export type Order = typeof orders.$inferSelect
export const ORDER_STATUSES = ["new", "confirmed", "done", "cancelled"] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]
