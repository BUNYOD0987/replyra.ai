/**
 * Серия сообщений в Telegram → один вопрос покупателя.
 *
 * Люди пишут частями: «Здравствуйте», «сколько стоит», «доставка есть?».
 * Раньше каждая часть шла своей задачей: три ответа вразнобой (первый — на
 * голое приветствие) и три списания с тарифа за один вопрос.
 *
 * Теперь текстовое сообщение не отвечается сразу, а откладывается в Redis, и
 * на него ставится отложенная задача с паузой агента. Каждое следующее
 * сообщение серии ставит свою задачу и объявляет «последняя — я». Когда паузы
 * истекают, ранние задачи видят, что они уже не последние, и уходят ни с чем;
 * последняя забирает всю серию и проходит обычный путь канала как одно
 * сообщение: один ответ, одно списание.
 *
 * Отличие от альбома (telegram-album): у альбома есть общий media_group_id и
 * части приходят за доли секунды, поэтому там одна задача на весь альбом. У
 * серии общего признака нет — только «человек ещё пишет», и ждать приходится
 * от ПОСЛЕДНЕГО сообщения, а не от первого.
 */
import type { TelegramInboundPayload } from "@replyra/queues"
import type IORedis from "ioredis"
import { connection } from "../redis"

/** Имя отложенной задачи серии в очереди telegram-inbound. */
export const BURST_JOB = "burst"

/**
 * Дольше этого от первого сообщения серии не ждём, сколько бы человек ни
 * писал: без предела тот, кто пишет без остановки, не получил бы ответа
 * никогда.
 */
export const MAX_BURST_WAIT_MS = 20_000

/** С запасом на лежащий воркер: отложенная задача стартует позже, а серия
 *  должна её дождаться. */
const BURST_TTL_S = 24 * 60 * 60

type BurstRef = Pick<
  TelegramInboundPayload,
  "botId" | "accountId" | "businessConnectionId" | "chatId"
>

/**
 * Носитель диалога. Бизнес-чат приходит через того же бота, но это другой
 * разговор (см. telegram-carrier) — серии бота и бизнес-аккаунта не смешиваем.
 */
function carrierOf(d: BurstRef): string {
  return d.businessConnectionId ?? d.botId ?? d.accountId ?? "unknown"
}

function burstKey(d: BurstRef): string {
  return `tg-burst:${carrierOf(d)}:${d.chatId}`
}

/** Снимок забранной серии — по нему повтор задачи получает тот же набор. */
function takenKey(token: string): string {
  return `tg-burst-taken:${token}`
}

/** Ровно три сегмента через «:» — другие BullMQ не принимает. В исходном id
 *  задачи двоеточия есть (`tga:<аккаунт>:<сообщение>`), поэтому их заменяем. */
export function burstJobId(d: BurstRef, token: string): string {
  const safe = (s: string) => s.replace(/[:\s]/g, "_")
  return `tgbur:${safe(carrierOf(d))}:${safe(d.chatId)}_${safe(token)}`
}

// Запись сообщения, отметка «последний — я» и начало серии — одним шагом.
// Элемент множества включает token (id исходной задачи): повтор той же задачи
// даёт тот же элемент и не удваивает сообщение, а два одинаковых текста от
// клиента — это два разных token и два элемента.
const STASH = `
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[4])
redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4])
redis.call('SET', KEYS[3], ARGV[1], 'EX', ARGV[4], 'NX')
return redis.call('GET', KEYS[3])`

/**
 * Отложить сообщение серии. Возвращает, на сколько отложить задачу этого
 * сообщения: полная пауза, но не позже предела от начала серии.
 *
 * `token` — id исходной входящей задачи: он устойчив к повторам BullMQ.
 */
export async function stashBurstMessage(
  d: TelegramInboundPayload,
  token: string,
  waitMs: number,
  nowMs: number = Date.now(),
  redis: IORedis = connection,
): Promise<{ delayMs: number }> {
  const key = burstKey(d)
  const firstAt = Number(
    await redis.eval(
      STASH,
      3,
      key,
      `${key}:last`,
      `${key}:first`,
      nowMs,
      JSON.stringify({ token, d }),
      token,
      BURST_TTL_S,
    ),
  )
  const untilCap = firstAt + MAX_BURST_WAIT_MS - nowMs
  return { delayMs: Math.max(0, Math.min(waitMs, untilCap)) }
}

// Забрать серию может только задача последнего сообщения. Серия переезжает в
// снимок под token этой задачи: повтор после сбоя читает тот же снимок, а
// новое сообщение начинает новую серию с чистого листа.
const TAKE = `
if redis.call('EXISTS', KEYS[4]) == 1 then return redis.call('ZRANGE', KEYS[4], 0, -1) end
if redis.call('GET', KEYS[2]) ~= ARGV[1] then return false end
if redis.call('EXISTS', KEYS[1]) == 0 then return false end
redis.call('RENAME', KEYS[1], KEYS[4])
redis.call('EXPIRE', KEYS[4], ARGV[2])
redis.call('DEL', KEYS[2], KEYS[3])
return redis.call('ZRANGE', KEYS[4], 0, -1)`

/**
 * Забрать серию по порядку сообщений. null — эта задача уже не последняя:
 * человек дописал ещё, и ответит задача его последнего сообщения.
 */
export async function takeBurst(
  d: TelegramInboundPayload,
  token: string,
  redis: IORedis = connection,
): Promise<TelegramInboundPayload[] | null> {
  const key = burstKey(d)
  const members = (await redis.eval(
    TAKE,
    4,
    key,
    `${key}:last`,
    `${key}:first`,
    takenKey(token),
    token,
    BURST_TTL_S,
  )) as string[] | null
  if (!members || members.length === 0) return null
  return members.map((m) => (JSON.parse(m) as { d: TelegramInboundPayload }).d)
}

/**
 * Сообщения серии → одно сообщение для обычного пути воркера. Тексты идут по
 * порядку с новой строки; имя, @username и язык — из последнего сообщения:
 * оно самое свежее.
 */
export function mergeBurst(parts: TelegramInboundPayload[]): TelegramInboundPayload {
  if (parts.length === 1) return parts[0] as TelegramInboundPayload
  const last = parts[parts.length - 1] as TelegramInboundPayload
  return {
    ...last,
    text: parts
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join("\n"),
    kind: "text",
  }
}
