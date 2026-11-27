import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

/* ── Telegram Mini App: привязка владельца ──────────────── */

/**
 * Кто из Telegram имеет право открывать полный кабинет в мини-аппе бота.
 *
 * Мини-апп открывается из бота ЛЮБОГО его пользователя, а подпись initData
 * доказывает только «человек из этого бота», но не «владелец магазина».
 * Поэтому полный кабинет в Telegram выдаётся по явной привязке: владелец
 * получает одноразовый код на сайте, вводит его в мини-аппе — и его
 * telegram-д id навсегда связывается с воркспейсом.
 *
 * Один Telegram-аккаунт — один воркспейс: привязка перезаписывается. Для
 * двух магазинов владелец пусть использует веб-кабинет.
 */
export const miniappLinks = pgTable(
  "miniapp_links",
  {
    /** Telegram user id из initData. */
    telegramUserId: text("telegram_user_id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("miniapp_links_workspace_idx").on(t.workspaceId)],
)

/**
 * Одноразовые коды привязки. 6 цифр, живут 15 минут, создаются из кабинета
 * (Настройки → «Кабинет в Telegram»). После успешного ввода строка удаляется.
 */
export const miniappLinkCodes = pgTable(
  "miniapp_link_codes",
  {
    code: text("code").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("miniapp_link_codes_workspace_idx").on(t.workspaceId)],
)
