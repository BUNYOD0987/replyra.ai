import { db, schema } from "@replyra/db"
import { decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"

/**
 * «Печатает…» в чате, пока агент готовит ответ.
 *
 * Между сообщением клиента и ответом проходит 5–7 секунд: пауза серии
 * (telegram-burst) плюс модель. Без индикатора человек всё это время смотрит
 * на пустой чат и думает, что бот завис.
 *
 * Telegram держит статус ~5 секунд или до первого сообщения бота, поэтому
 * его надо обновлять, пока ответ не готов.
 *
 * Только для бота (и бизнес-чата через бота): у личного аккаунта статус
 * «печатает» шёл бы от имени владельца — это не наше решение.
 *
 * Индикатор — украшение: любой сбой (сеть, отозванный токен) глотается и
 * никогда не стоит клиенту ответа.
 */

export type TypingTarget = {
  botId?: string
  businessConnectionId?: string
  chatId: string
}

type SendTyping = (target: TypingTarget & { botId: string }) => Promise<void>

/** Telegram гасит статус через ~5 с — обновляем чуть раньше. */
const REFRESH_MS = 4_000
/** Потолок на случай, если stop() не позовут (задача упала). */
const MAX_MS = 25_000

const sendTypingViaBotApi: SendTyping = async (t) => {
  const [bot] = await db
    .select({ token: schema.telegramBots.botTokenEncrypted })
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.id, t.botId))
    .limit(1)
  if (!bot) return
  await fetch(`https://api.telegram.org/bot${decryptSecret(bot.token)}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: t.chatId,
      action: "typing",
      ...(t.businessConnectionId ? { business_connection_id: t.businessConnectionId } : {}),
    }),
    signal: AbortSignal.timeout(3_000),
  })
}

/** Один раз показать «печатает…» (на время паузы серии). */
export function sendTyping(target: TypingTarget, send: SendTyping = sendTypingViaBotApi): void {
  if (!target.botId) return
  send({ ...target, botId: target.botId }).catch(() => {})
}

/**
 * Показывать «печатает…», пока не позовут stop() (или не истечёт потолок).
 * Первый статус уходит сразу.
 */
export function keepTyping(
  target: TypingTarget,
  opts: { send?: SendTyping; refreshMs?: number; maxMs?: number } = {},
): { stop: () => void } {
  if (!target.botId) return { stop: () => {} }
  const send = opts.send ?? sendTypingViaBotApi
  const tick = () => sendTyping(target, send)
  tick()
  const timer = setInterval(tick, opts.refreshMs ?? REFRESH_MS)
  const cap = setTimeout(() => clearInterval(timer), opts.maxMs ?? MAX_MS)
  return {
    stop: () => {
      clearInterval(timer)
      clearTimeout(cap)
    },
  }
}
