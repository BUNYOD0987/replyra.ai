import { connection } from "../redis"

/**
 * Потолок ответов ИИ на один чат в час.
 *
 * Месячная квота считает сообщения на весь воркспейс, а не на собеседника. Без
 * отдельного потолка один чат мог выбрать её целиком: два автоответчика,
 * замкнувшиеся друг на друга, или человек, который нарочно шлёт сообщение за
 * сообщением, — и к утру у владельца не оставалось ответов для настоящих
 * клиентов. 40 в час — это ответ каждые полторы минуты целый час подряд: живой
 * разговор о покупке туда укладывается, а петля — нет.
 */
export const REPLY_CAP_PER_HOUR = 40

const HOUR_MS = 60 * 60 * 1000
/** Два часа: ключ переживает свой час и исчезает сам. */
const KEY_TTL_SECONDS = 2 * 60 * 60

/**
 * Занять место под ещё один ответ в этом чате.
 *
 * `bucket` — номер текущего часа: по нему канал дедуплицирует фразу «оператор
 * свяжется», чтобы она ушла один раз за час, а не на каждое сообщение сверх
 * потолка.
 *
 * Redis недоступен — разрешаем: потолок защищает квоту, и превращать сбой
 * инфраструктуры в молчание перед всеми клиентами было бы хуже того, от чего
 * он защищает.
 */
export async function takeReplySlot(
  conversationId: string,
  nowMs: number = Date.now(),
): Promise<{ allowed: boolean; bucket: number }> {
  const bucket = Math.floor(nowMs / HOUR_MS)
  const key = `cap:reply:${conversationId}:${bucket}`
  try {
    const used = await connection.incr(key)
    if (used === 1) await connection.expire(key, KEY_TTL_SECONDS)
    return { allowed: used <= REPLY_CAP_PER_HOUR, bucket }
  } catch {
    return { allowed: true, bucket }
  }
}
