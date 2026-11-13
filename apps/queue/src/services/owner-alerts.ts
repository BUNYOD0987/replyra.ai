import { db, schema } from "@replyra/db"
import { QUEUE, type TelegramOutboundPayload, getQueue } from "@replyra/queues"
import { orderCard } from "@replyra/shared"
import { and, eq, isNotNull } from "drizzle-orm"
import { connection } from "../redis"

/**
 * Оповещения владельцу бизнеса в его же Telegram-боте.
 *
 * Бот отвечает клиентам сам, но есть два момента, когда нужен человек, а
 * владелец узнавал о них, только заходя в кабинет:
 *  - диалог передан человеку (узел «Оператору» в сценарии);
 *  - клиент пишет в диалог, который уже ведёт владелец, — бот в нём молчит,
 *    и без оповещения человек просто ждал.
 * Карточка уходит в чат, который владелец привязал кнопкой «Получать
 * уведомления» (telegram_bots.notify_chat_id), со ссылкой прямо в диалог.
 */

/** Не чаще раза в 10 минут на диалог: переписка из пяти сообщений подряд — одно оповещение. */
export const ALERT_THROTTLE_S = 10 * 60
const MAX_TEXT = 300

export type AlertKind = "waiting" | "handoff"

export function cabinetLink(
  conversationId: string,
  webUrl = process.env.WEB_URL ?? "",
): string | null {
  const base = webUrl.replace(/\/$/, "")
  // Без префикса языка: сайт сам уведёт на язык владельца.
  return base ? `${base}/app/conversations?open=${conversationId}` : null
}

function clip(text: string): string {
  const flat = text.trim()
  return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT)}…` : flat
}

function who(contactName?: string | null, username?: string | null): string {
  return [contactName?.trim(), username ? `@${username}` : null].filter(Boolean).join(" · ")
}

export function alertCard(args: {
  kind: AlertKind
  contactName?: string | null
  username?: string | null
  text: string
  link: string | null
}): string {
  const head =
    args.kind === "handoff" ? "🙋 Бот передал вам диалог" : "💬 Клиент ждёт ответа в вашем диалоге"
  return [
    head,
    who(args.contactName, args.username) || null,
    "",
    `«${clip(args.text)}»`,
    args.link ? "" : null,
    args.link ? `Ответить: ${args.link}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n")
}

/** Бот, через который писать владельцу: тот, в который пришло сообщение, иначе любой с привязкой. */
async function notifyBot(
  workspaceId: string,
  botId?: string | null,
): Promise<{ id: string; chatId: string } | null> {
  const rows = await db
    .select({ id: schema.telegramBots.id, chatId: schema.telegramBots.notifyChatId })
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.workspaceId, workspaceId),
        isNotNull(schema.telegramBots.notifyChatId),
        ...(botId ? [eq(schema.telegramBots.id, botId)] : []),
      ),
    )
    .limit(1)
  const row = rows[0]
  return row?.chatId ? { id: row.id, chatId: row.chatId } : null
}

/**
 * Оповестить владельца. Ничего не бросает: оповещение — дополнение к работе
 * бота, и его сбой не должен стоить клиенту ответа или ретрая задачи.
 */
export async function alertOwner(args: {
  kind: AlertKind
  workspaceId: string
  conversationId: string
  botId?: string | null
  /** Чат, откуда пришло сообщение: владелец, пишущий своему боту, не оповещает сам себя. */
  senderChatId?: string
  contactName?: string | null
  username?: string | null
  text: string
}): Promise<boolean> {
  try {
    const bot = await notifyBot(args.workspaceId, args.botId)
    if (!bot || bot.chatId === args.senderChatId) return false
    const fresh = await connection.set(
      `owner-alert:${args.conversationId}`,
      "1",
      "EX",
      ALERT_THROTTLE_S,
      "NX",
    )
    if (fresh !== "OK") return false
    const card: TelegramOutboundPayload = {
      botId: bot.id,
      chatId: bot.chatId,
      conversationId: args.conversationId,
      text: alertCard({ ...args, link: cabinetLink(args.conversationId) }),
    }
    await getQueue(QUEUE.telegramOutbound).add("owner-alert", card, {
      jobId: `owner-${args.kind}-${args.conversationId}-${Date.now()}`,
    })
    return true
  } catch (e) {
    console.error("[queue] оповещение владельцу не ушло:", e instanceof Error ? e.message : e)
    return false
  }
}

/**
 * Карточка нового заказа — владельцу, в чат, привязанный кнопкой «Получать
 * уведомления». Заказ читается из базы по id: в карточку попадает то, что
 * сохранено, а не то, что пересказала модель.
 *
 * Свой ключ дедупликации — по заказу, а не по диалогу: общий десятиминутный
 * интервал для «клиент ждёт» проглотил бы заказ, пришедший следом за обычным
 * оповещением. Повтор задачи второй карточки не даст.
 */
export async function alertOwnerAboutOrder(args: {
  workspaceId: string
  orderId: string
  conversationId: string
  botId?: string | null
  /** Владелец, оформляющий заказ у собственного бота, себя не оповещает. */
  senderChatId?: string
}): Promise<boolean> {
  try {
    const bot = await notifyBot(args.workspaceId, args.botId)
    if (!bot || bot.chatId === args.senderChatId) return false
    const [order] = await db
      .select()
      .from(schema.orders)
      .where(
        and(eq(schema.orders.id, args.orderId), eq(schema.orders.workspaceId, args.workspaceId)),
      )
      .limit(1)
    if (!order) return false
    const fresh = await connection.set(
      `owner-alert:order:${order.id}`,
      "1",
      "EX",
      24 * 60 * 60,
      "NX",
    )
    if (fresh !== "OK") return false
    const card: TelegramOutboundPayload = {
      botId: bot.id,
      chatId: bot.chatId,
      conversationId: args.conversationId,
      text: orderCard(order, process.env.WEB_URL ?? ""),
    }
    await getQueue(QUEUE.telegramOutbound).add("owner-alert", card, {
      jobId: `owner-order-${order.id}`,
    })
    return true
  } catch (e) {
    console.error("[queue] карточка заказа владельцу не ушла:", e instanceof Error ? e.message : e)
    return false
  }
}

type Lang = "uz" | "ru" | "en"

const LINK_REPLY: Record<"ok" | "stale", Record<Lang, string>> = {
  ok: {
    ru: "Готово ✓ Сюда будут приходить уведомления: новые клиенты и диалоги, где клиент ждёт человека.\nОтключить можно в кабинете → «Интеграции».",
    uz: "Tayyor ✓ Bu yerga bildirishnomalar keladi: yangi mijozlar va mijoz odamni kutayotgan suhbatlar.\nOʻchirish — kabinetda, «Integratsiyalar» boʻlimida.",
    en: "Done ✓ Notifications will arrive here: new customers and conversations where a customer is waiting for a human.\nTurn them off in your dashboard → Integrations.",
  },
  stale: {
    ru: "Ссылка устарела. Нажмите «Получать уведомления» в кабинете ещё раз — ссылка действует 15 минут.",
    uz: "Havola eskirgan. Kabinetda «Bildirishnomalarni olish» tugmasini yana bosing — havola 15 daqiqa amal qiladi.",
    en: "This link has expired. Press “Get notifications” in your dashboard again — the link works for 15 minutes.",
  },
}

/** Ответ владельцу на /start notify_… — на языке его Telegram. */
export function notifyLinkReply(ok: boolean, languageCode?: string | null): string {
  const c = languageCode?.toLowerCase().split(/[-_]/)[0]
  const lang: Lang = c === "ru" || c === "en" ? c : "uz"
  return LINK_REPLY[ok ? "ok" : "stale"][lang]
}
