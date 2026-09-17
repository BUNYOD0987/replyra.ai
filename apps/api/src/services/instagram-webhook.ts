/**
 * Событие директа Instagram из вебхука → то, что уходит в очередь.
 *
 * Раньше вебхук брал только `message.text`, и всё остальное — голосовое, фото,
 * стикер, пересланный пост или рилс — пропадало молча: человек писал, бот
 * молчал. Теперь вложение едет в задачу с типом и ссылкой CDN, а понимает его
 * воркер (apps/queue/src/services/instagram-media.ts).
 */
import type { InstagramInboundPayload } from "@replyra/queues"

type Attachment = NonNullable<InstagramInboundPayload["attachment"]>

export type MetaMessagingEvent = {
  sender?: { id: string }
  recipient?: { id: string }
  message?: {
    text?: string
    mid?: string
    is_echo?: boolean
    is_deleted?: boolean
    is_unsupported?: boolean
    attachments?: Array<{
      type?: string
      payload?: { url?: string; title?: string; sticker_id?: string | number }
    }>
    reply_to?: { story?: { id?: string; url?: string } }
  }
}

export type ParsedInstagramMessage = {
  text: string
  attachment?: Attachment
  storyReply?: boolean
}

/** Типы вложений из справочника вебхуков → что с ними делает воркер. */
const KIND_BY_TYPE: Record<string, Attachment["kind"]> = {
  audio: "voice",
  image: "photo",
  video: "video",
  sticker: "sticker",
  like_heart: "sticker",
  animated_image_share: "sticker",
  share: "post",
  ig_post: "post",
  media: "post",
  story: "post",
  ig_story: "post",
  ig_reel: "reel",
  reel: "reel",
  story_mention: "story_mention",
  file: "file",
}

/**
 * Ссылку на файл воркер скачивает со своего сервера, поэтому пропускаем только
 * https на CDN Meta. Подпись вебхука уже проверена, но скачивать произвольный
 * адрес из тела запроса — лишний риск, если проверку когда-нибудь ослабят.
 */
const META_CDN = /(^|\.)(fbsbx\.com|cdninstagram\.com|fbcdn\.net|instagram\.com)$/i

function safeCdnUrl(raw: string | undefined): string | undefined {
  if (!raw || raw.length > 4096) return undefined
  try {
    const u = new URL(raw)
    return u.protocol === "https:" && META_CDN.test(u.hostname) ? u.toString() : undefined
  } catch {
    return undefined
  }
}

export function parseInstagramMessage(ev: MetaMessagingEvent): ParsedInstagramMessage | null {
  const m = ev.message
  // Эхо — наши же исходящие: ответ на них зациклил бы агента сам на себя.
  if (!m || m.is_echo || m.is_deleted) return null

  const text = m.text ?? ""
  const raw = m.attachments?.[0]
  let attachment: Attachment | undefined
  if (raw) {
    const type = raw.type ?? ""
    const kind =
      type === "image" && raw.payload?.sticker_id ? "sticker" : (KIND_BY_TYPE[type] ?? "file")
    const url = safeCdnUrl(raw.payload?.url)
    const title = type === "like_heart" ? "❤️" : raw.payload?.title?.trim() || undefined
    attachment = { kind, ...(url ? { url } : {}), ...(title ? { title } : {}) }
  } else if (m.is_unsupported) {
    attachment = { kind: "file" }
  }

  if (!text && !attachment) return null
  return {
    text,
    ...(attachment ? { attachment } : {}),
    ...(m.reply_to?.story ? { storyReply: true } : {}),
  }
}
