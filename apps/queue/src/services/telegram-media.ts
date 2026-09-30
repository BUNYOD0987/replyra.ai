/**
 * Голосовое или фото из Telegram-бота → текст для обычного пути канала.
 *
 * Работает только для бота (@BotFather): файл берётся у Bot API по fileId.
 * У личного аккаунта (MTProto) файл скачивается живым клиентом по объекту
 * сообщения, который не переживает очередь, — там пока прежняя заглушка.
 */
import { detectReplyLanguage } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import type { TelegramInboundPayload } from "@replyra/queues"
import { decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { resolveLang } from "./greeting"
import { MAX_VOICE_SEC } from "./media-replies"
import { MediaError, type MediaText, downloadCapped, fileToMediaText } from "./media-text"

export type { MediaText } from "./media-text"

/** Фото и голосовые у Telegram заметно меньше; больше — это уже не вопрос в чат. */
const MAX_BYTES = 10 * 1024 * 1024
const FETCH_TIMEOUT_MS = 20_000
/** Файлы бота отдаёт только сам Bot API — перенаправлений в чужие места не ждём. */
const TELEGRAM_API_HOST = /^api\.telegram\.org$/

/**
 * Скачать файл бота. Адрес содержит токен бота — в ошибки и логи он не
 * попадает: наружу уходит только код причины.
 */
export async function downloadBotFile(botId: string, fileId: string): Promise<Uint8Array> {
  const [bot] = await db
    .select({ token: schema.telegramBots.botTokenEncrypted })
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.id, botId))
    .limit(1)
  if (!bot) throw new MediaError("failed")
  const token = decryptSecret(bot.token)

  const meta = await fetch(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`,
    { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
  ).catch(() => null)
  const info = (await meta?.json().catch(() => null)) as {
    ok?: boolean
    result?: { file_path?: string; file_size?: number }
  } | null
  const path = info?.ok ? info.result?.file_path : undefined
  if (!path) throw new MediaError("failed")
  if ((info?.result?.file_size ?? 0) > MAX_BYTES) throw new MediaError("too_large")

  const { bytes } = await downloadCapped(
    `https://api.telegram.org/file/bot${token}/${path}`,
    MAX_BYTES,
    TELEGRAM_API_HOST,
  )
  return bytes
}

export async function mediaToText(
  d: TelegramInboundPayload,
  agentLang?: string | null,
): Promise<MediaText> {
  const kind = d.mediaKind
  if ((kind !== "voice" && kind !== "photo") || !d.media || !d.botId) {
    return { ok: false, reason: "unsupported" }
  }
  if (kind === "voice" && (d.media.durationSec ?? 0) > MAX_VOICE_SEC) {
    return { ok: false, reason: "too_long" }
  }
  if ((d.media.fileSize ?? 0) > MAX_BYTES) return { ok: false, reason: "too_large" }

  try {
    const data = await downloadBotFile(d.botId, d.media.fileId)
    const caption = d.text.trim()
    const lang = detectReplyLanguage(caption) ?? resolveLang(d.languageCode, agentLang ?? undefined)
    return await fileToMediaText({
      kind,
      data,
      mediaType: d.media.mimeType ?? (kind === "voice" ? "audio/ogg" : "image/jpeg"),
      caption,
      lang,
    })
  } catch (e) {
    const reason = e instanceof MediaError ? e.reason : "failed"
    console.warn(
      `[queue] ${kind} не превратилось в текст (${reason}). workspace=${d.workspaceId} bot=${d.botId}`,
      e instanceof MediaError ? "" : e instanceof Error ? e.name : "unknown",
    )
    return { ok: false, reason }
  }
}
