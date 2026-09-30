import { boolean, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { user } from "./auth"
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
    // null — бессрочно (так выдают Enterprise по договору из консоли).
    periodEnd: timestamp("period_end", { withTimezone: true }),
    // Выдан из консоли разработчика, а не куплен (заявка или онлайн-оплата).
    // Без этого признака «Доход/мес» считал доходом любой тариф, выданный
    // вручную, — в том числе бесплатно, в подарок или для проверки.
    manual: boolean("manual").default(false).notNull(),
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
    // set null, а не cascade: сведения об оплате (сумма, дата, номер платежа)
    // обязаны пережить удаление аккаунта — это бухгалтерский учёт, и так
    // обещает /data-deletion. После удаления запись обезличена: воркспейса нет.
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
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

/**
 * Заявка на платный тариф.
 *
 * Пока онлайн-оплата отложена (PAYMENTS_READY), это и есть покупка: клиент
 * выбирает тариф и период в кабинете, владелец получает уведомление в
 * Telegram и включает тариф одной кнопкой в консоли. До заявки путь был в
 * шесть шагов и два чата — клиент писал в бота, бот давал личный номер, там
 * заново спрашивали email, чтобы найти аккаунт.
 *
 * Сумма фиксируется в момент заявки: скидка за период и цена тарифа могут
 * поменяться, а договаривались о той, что клиент видел на экране.
 *
 * Включённая заявка — запись о продаже, и она переживает удаление аккаунта
 * (set null, а не cascade): тариф, срок, сумма и даты остаются, а кто купил —
 * нет. Новые и отменённые заявки — просто данные аккаунта, их вместе с чатом
 * клиента стирает deleteUserAccount.
 */
export const planRequests = pgTable(
  "plan_requests",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    planId: text("plan_id").notNull(), // lite | pro | business
    periodMonths: integer("period_months").default(1).notNull(), // 1 | 3 | 12
    amountUzs: integer("amount_uzs").notNull(), // итог за период, скидка учтена
    status: text("status").default("new").notNull(), // new | done | cancelled
    // Чат клиента с ботом-продавцом. Появляется, когда клиент открыл бота по
    // ссылке заявки: туда бот пишет «тариф включён», и туда владелец отвечает.
    customerChatId: text("customer_chat_id"),
    // Язык из профиля Telegram на момент открытия бота — «тариф включён»
    // пишем на нём, а не на языке интерфейса владельца.
    customerLang: text("customer_lang"), // uz | ru | en
    // Диалог клиента в инбоксе бренд-воркспейса: из консоли — сразу к переписке.
    conversationId: text("conversation_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    handledBy: text("handled_by"), // email developer'а; без FK — переживает его удаление
  },
  (t) => [
    index("plan_requests_status_idx").on(t.status, t.createdAt),
    index("plan_requests_workspace_idx").on(t.workspaceId),
  ],
)

export type PlanRequest = typeof planRequests.$inferSelect
