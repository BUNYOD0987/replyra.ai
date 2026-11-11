import { db, schema } from "@replyra/db"
import { QUEUE, type TelegramOutboundPayload, getQueue, producerConnection } from "@replyra/queues"
import { and, eq, isNotNull } from "drizzle-orm"

/**
 * Оповещение владельцу в его Telegram-боте: бот в чате на сайте передал диалог
 * человеку.
 *
 * В мессенджерах об этом будит воркер (apps/queue/services/owner-alerts), а в
 * чате на сайте не будил никто: диалог тихо уходил в «Ждут вас», и владелец
 * узнавал о нём, только зайдя в кабинет. Для гостя с QR-таблички это значило
 * бы, что жалобу никто не увидит, пока он ещё в зале.
 *
 * Карточка уходит в чат, который владелец привязал кнопкой «Получать
 * уведомления». Нет привязки — нет и оповещения. Ничего не бросает: сбой
 * оповещения не должен стоить посетителю ответа.
 */

/** Не чаще раза в 10 минут на диалог — тот же шаг, что у воркера. */
const ALERT_THROTTLE_S = 10 * 60
const MAX_TEXT = 300

function cabinetLink(conversationId: string): string | null {
  const base = (process.env.WEB_URL ?? "").replace(/\/$/, "")
  // Без префикса языка: сайт сам уведёт на язык владельца.
  return base ? `${base}/app/conversations?open=${conversationId}` : null
}

export function handoffCard(args: { text: string; fromQr: boolean; link: string | null }): string {
  const flat = args.text.trim()
  const quote = flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT)}…` : flat
  return [
    args.fromQr ? "🙋 Гость с QR-таблички ждёт вас" : "🙋 Бот в чате на сайте передал вам диалог",
    "",
    `«${quote}»`,
    args.link ? "" : null,
    args.link ? `Открыть: ${args.link}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n")
}

export async function alertOwnerOfWebHandoff(args: {
  workspaceId: string
  conversationId: string
  text: string
  fromQr: boolean
}): Promise<boolean> {
  try {
    const [bot] = await db
      .select({ id: schema.telegramBots.id, chatId: schema.telegramBots.notifyChatId })
      .from(schema.telegramBots)
      .where(
        and(
          eq(schema.telegramBots.workspaceId, args.workspaceId),
          isNotNull(schema.telegramBots.notifyChatId),
        ),
      )
      .limit(1)
    if (!bot?.chatId) return false
    const fresh = await producerConnection.set(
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
      text: handoffCard({ ...args, link: cabinetLink(args.conversationId) }),
    }
    await getQueue(QUEUE.telegramOutbound).add("owner-alert", card, {
      jobId: `owner-handoff-${args.conversationId}-${Date.now()}`,
    })
    return true
  } catch (e) {
    console.error("[api] оповещение владельцу не ушло:", e instanceof Error ? e.message : e)
    return false
  }
}
