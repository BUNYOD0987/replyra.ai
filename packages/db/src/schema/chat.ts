import { sql } from "drizzle-orm"
import { index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { workspaces } from "./workspaces"

/* ── Product: conversations & messages (§3) ───────── */

export const conversations = pgTable(
  "conversations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // web | telegram | instagram | whatsapp
    externalChatId: text("external_chat_id"),
    /**
     * Через что именно пришёл диалог внутри канала: "bot" или "account"
     * для Telegram, пусто для остальных.
     *
     * Без этого два разных разговора склеивались в один: в приватном чате
     * Bot API отдаёт chat.id, равный user id, а MTProto — тот же user id, так
     * что бот и личный номер писали в одну переписку. И ответ оператора уходил
     * не туда, откуда пришло сообщение: канал угадывался по привязке агента,
     * с жёстким приоритетом бота.
     *
     * NOT NULL с пустой строкой, а не NULL: NULL не конфликтует в уникальном
     * индексе и сломал бы защиту от дублей для остальных каналов.
     */
    carrier: text("carrier").default("").notNull(),
    contactName: text("contact_name"),
    /** @username в Telegram — по нему владелец пишет человеку напрямую. */
    contactUsername: text("contact_username"),
    /** Телефон, который человек оставил кнопкой «оставить номер» в Telegram. */
    contactPhone: text("contact_phone"),
    /**
     * Когда владельцу ушло уведомление о новом человеке. Отметка, а не счётчик
     * сообщений: переживает ретраи задачи и дедуп, поэтому уведомление уходит
     * ровно один раз на разговор.
     */
    leadNotifiedAt: timestamp("lead_notified_at", { withTimezone: true }),
    /**
     * Откуда человек пришёл в диалог, если это известно: "qr" — отсканировал
     * QR-табличку в заведении (deep-link /start qr). Такой гость стоит у
     * стойки: жалобу агент сразу передаёт владельцу, а не обсуждает сам.
     */
    source: text("source"),
    status: text("status").default("active").notNull(),
    // Bitrix24 lead id once the conversation has been synced to CRM. Doubles as
    // an idempotency guard: sync only fires when this is null.
    crmLeadId: text("crm_lead_id"),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).defaultNow().notNull(),
    /**
     * Когда владелец закрыл диалог («вопрос решён»). Диалог считается закрытым,
     * пока после этой отметки не было новых сообщений: написал клиент —
     * lastMessageAt уходит вперёд, и диалог сам возвращается в работу. Поэтому
     * это отметка времени, а не статус: воркерам каналов не нужно знать о
     * закрытии и «переоткрывать» что-либо.
     */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /**
     * Оценка клиента после ответа агента: 1 — 👍, -1 — 👎. Ставится только
     * самим клиентом (callback из Telegram), не агентом и не владельцем.
     */
    csat: integer("csat"),
    csatAt: timestamp("csat_at", { withTimezone: true }),
    /**
     * Теги диалога через запятую: «доставка, возврат». Ставит владелец из
     * кабинета и агент (инструментом), чтобы фильтровать входящие по темам.
     */
    tags: text("tags").default("").notNull(),
  },
  // The two hottest lookups in the product had no index at all — this table
  // and `messages` grow faster than any other, and both were sequential scans:
  // the inbox listing, and the find-or-create that runs on EVERY inbound
  // message. Unindexed, one busy workspace slows the inbound path for every
  // other tenant, because the scan reads their rows too.
  (t) => [
    index("conversations_ws_last_msg_idx").on(t.workspaceId, t.lastMessageAt),
    index("conversations_lookup_idx").on(t.workspaceId, t.agentId, t.channel, t.externalChatId),
    // Уникальность диалога на уровне БД, а не «на честном слове» кода.
    // find-or-create делает SELECT, а потом INSERT — при concurrency: 4 два
    // сообщения одного клиента обрабатываются параллельно, оба не находят
    // строку и оба вставляют. Итог: раздвоенная история (агент не помнит,
    // что писали минуту назад) и два лида в CRM на одного человека.
    // Частичный: web-чат кабинета создаёт диалоги без external_chat_id.
    uniqueIndex("conversations_external_unique")
      .on(t.workspaceId, t.agentId, t.channel, t.externalChatId, t.carrier)
      .where(sql`external_chat_id is not null`),
  ],
)

export const messages = pgTable(
  "messages",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    partsJson: text("parts_json").notNull(), // UIMessage parts (AI SDK v7)
    tokensIn: integer("tokens_in").default(0).notNull(),
    tokensOut: integer("tokens_out").default(0).notNull(),
    /**
     * Idempotency key (e.g. `tg-in:<jobId>:user`) — dedupes queue-job retries.
     * Nullable: non-queue writers (web chat) omit it. A duplicate insert is a
     * no-op via ON CONFLICT (dedupe_key) DO NOTHING.
     */
    dedupeKey: text("dedupe_key").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  // Loading the last N messages of a conversation happens before every single
  // AI reply. Without this it is a full scan of every message in the database.
  (t) => [index("messages_conv_created_idx").on(t.conversationId, t.createdAt)],
)

/* ── Legacy chat_messages (kept for backward compat; unused in code) ── */

export const chatMessages = pgTable("chat_messages", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  agentId: text("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

export type Conversation = typeof conversations.$inferSelect
export type Message = typeof messages.$inferSelect
export type ChatMessage = typeof chatMessages.$inferSelect
