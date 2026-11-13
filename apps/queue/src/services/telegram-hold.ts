import { telegramHoldKey } from "@replyra/queues"
import type IORedis from "ioredis"
import { connection } from "../redis"

/**
 * Ведёт ли владелец этот чат сам прямо сейчас.
 *
 * Нужно воркеру перед ответом на серию сообщений: признак holdActive
 * вычисляется, когда сообщение приходит, а отвечает агент на несколько секунд
 * позже — и за эту паузу владелец успевает написать клиенту руками.
 *
 * Redis недоступен — считаем, что не ведёт: молчание перед клиентом из-за
 * сбоя инфраструктуры хуже редкого двойного ответа.
 */
export async function isChatHeld(
  d: { botId?: string; accountId?: string; businessConnectionId?: string; chatId: string },
  redis: IORedis = connection,
): Promise<boolean> {
  const key = telegramHoldKey(d)
  if (!key) return false
  return redis
    .get(key)
    .then(Boolean)
    .catch(() => false)
}
