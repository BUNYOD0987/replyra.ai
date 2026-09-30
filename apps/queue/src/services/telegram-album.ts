/**
 * Альбом в Telegram → одно сообщение покупателя.
 *
 * Альбом из четырёх фото с подписью «сколько стоит?» приходит четырьмя
 * отдельными сообщениями с общим media_group_id, и подпись есть только у
 * одного. Раньше каждое шло своей задачей: четыре описания, четыре ответа
 * вразнобой (три — на фото без вопроса) и четыре списания с квоты.
 *
 * Теперь каждая часть откладывается в Redis, а на весь альбом ставится одна
 * отложенная задача (jobId один на альбом — BullMQ отбросит повторы). Через
 * ALBUM_WAIT_MS она забирает все части разом и проходит обычный путь канала
 * как одно сообщение: одно описание на фото, один ответ, одно списание.
 *
 * Опоздавшая часть — пришла, когда альбом уже забран, — не теряется: она
 * идёт обычным путём отдельным сообщением.
 */
import type { TelegramInboundPayload } from "@replyra/queues"
import type IORedis from "ioredis"
import { connection } from "../redis"
import type { MediaFailure } from "./media-replies"
import type { MediaText } from "./media-text"
import { mediaToText } from "./telegram-media"

/** Имя отложенной задачи альбома в очереди telegram-inbound. */
export const ALBUM_JOB = "album"
/** Сколько ждать остальные части: Telegram шлёт их подряд, за доли секунды. */
export const ALBUM_WAIT_MS = 2_500
/**
 * Части хранятся с запасом: если воркер лежал, отложенная задача стартует
 * позже, а без частей ответила бы только на первую.
 */
const ALBUM_TTL_S = 24 * 60 * 60
/** Больше фото модель не описывает: остальные в переписке — меткой «[photo]». */
export const MAX_ALBUM_READ = 5

type AlbumRef = Pick<TelegramInboundPayload, "botId" | "accountId" | "chatId" | "mediaGroupId">

function albumKey(d: AlbumRef): string {
  return `tg-album:${d.botId ?? d.accountId}:${d.chatId}:${d.mediaGroupId}`
}

/** Ровно три сегмента через «:» — другие BullMQ не принимает. */
export function albumJobId(d: AlbumRef): string {
  return `tgalb:${d.botId ?? d.accountId}:${d.chatId}_${d.mediaGroupId}`
}

// Проверка «альбом уже забран» и запись части — одним шагом: иначе часть,
// записанная между чтением и отметкой, пропала бы молча.
const STASH = `
if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1`

/**
 * Отложить часть альбома. false — альбом уже забран: эту часть обрабатываем
 * отдельно. Повтор задачи безопасен: та же часть — тот же элемент множества.
 */
export async function stashAlbumPart(
  d: TelegramInboundPayload,
  redis: IORedis = connection,
): Promise<boolean> {
  const key = albumKey(d)
  const added = await redis.eval(
    STASH,
    2,
    key,
    `${key}:taken`,
    d.messageId ?? Date.now(),
    JSON.stringify(d),
    ALBUM_TTL_S,
  )
  return added === 1
}

/**
 * Забрать все части альбома по порядку сообщений. Части не удаляются: повтор
 * задачи после сбоя получит тот же набор, а новые после отметки не добавятся.
 */
export async function takeAlbum(
  d: TelegramInboundPayload,
  redis: IORedis = connection,
): Promise<TelegramInboundPayload[]> {
  const key = albumKey(d)
  const res = await redis
    .multi()
    .set(`${key}:taken`, "1", "EX", ALBUM_TTL_S)
    .zrange(key, 0, -1)
    .exec()
  const members = (res?.[1]?.[1] as string[] | undefined) ?? []
  return members.map((m) => JSON.parse(m) as TelegramInboundPayload)
}

/** Подписи всех частей: обычно она одна, у первого фото. */
function albumCaption(parts: TelegramInboundPayload[]): string {
  return parts
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join("\n")
}

/**
 * Части альбома → одно сообщение для обычного пути воркера. Есть что читать
 * модели — «media» (прочтёт albumToText); нет, но есть подпись — текст, как у
 * одиночного видео с подписью; нет ничего — заглушка про неподдерживаемое.
 */
export function mergeAlbum(parts: TelegramInboundPayload[]): TelegramInboundPayload {
  const [first] = parts
  const text = albumCaption(parts)
  if (parts.some((p) => p.kind === "media")) {
    const media = parts.find((p) => p.kind === "media")
    return { ...first, text, kind: "media", mediaKind: media?.mediaKind, media: media?.media }
  }
  if (text) return { ...first, text, kind: "text" }
  return { ...first, text: "", kind: "unsupported", mediaKind: first.mediaKind }
}

/**
 * Прочитать фото альбома и собрать одну запись для переписки: описание
 * каждого фото по порядку, метки остального и подпись в конце. Подпись — это
 * вопрос человека: по ней же определяется язык ответа.
 */
export async function albumToText(
  parts: TelegramInboundPayload[],
  agentLang?: string | null,
): Promise<MediaText> {
  const caption = albumCaption(parts)
  const toRead = parts.filter((p) => p.kind === "media").slice(0, MAX_ALBUM_READ)
  // Подпись не передаём каждой части: она одна на весь альбом и встанет в конце.
  const read = new Map(
    await Promise.all(
      toRead.map(async (p) => [p, await mediaToText({ ...p, text: "" }, agentLang)] as const),
    ),
  )

  const lines: string[] = []
  const queries: string[] = caption ? [caption] : []
  const usage = { inputTokens: 0, outputTokens: 0 }
  let hint = ""
  let anyRead = false
  let failure: MediaFailure | null = null
  for (const p of parts) {
    const res = read.get(p)
    if (res?.ok) {
      anyRead = true
      lines.push(res.stored)
      queries.push(res.query)
      usage.inputTokens += res.usage.inputTokens
      usage.outputTokens += res.usage.outputTokens
      hint ||= res.languageHint
    } else {
      if (res && !failure) failure = res.reason
      lines.push(`[${p.mediaKind ?? "unknown"}]`)
    }
  }

  // Ни одно фото не прочиталось — как у одиночного: ответ на подпись или причина.
  if (!anyRead) return { ok: false, reason: failure ?? "unsupported" }
  if (caption) lines.push(caption)
  return {
    ok: true,
    stored: lines.join("\n"),
    query: queries.join("\n"),
    languageHint: caption || hint,
    usage,
  }
}
