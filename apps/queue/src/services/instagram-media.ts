/**
 * Вложение из директа Instagram → текст для обычного пути канала.
 *
 * Голосовое, фото и видео читает модель (файл по ссылке CDN Meta из вебхука —
 * токен не нужен). Стикер, упоминание в истории, пересланный пост или рилс и
 * ответ на историю модель не читает: они превращаются в метку (IG_MARK), по
 * которой агент понимает, что прислал человек, и отвечает по смыслу. Молчать
 * в ответ нельзя ни на что — человек решит, что бот сломан.
 */
import type { MediaKind } from "@replyra/ai"
import { detectReplyLanguage } from "@replyra/ai"
import type { InstagramInboundPayload } from "@replyra/queues"
import { META_CDN_HOST } from "@replyra/shared"
import { resolveLang } from "./greeting"
import { IG_MARK } from "./media-replies"
import { MediaError, type MediaText, downloadCapped, fileToMediaText } from "./media-text"

/** Голосовое и фото в директе заметно меньше; больше — это уже не вопрос в чат. */
const MAX_BYTES = 10 * 1024 * 1024
/** Файл идёт модели в теле запроса (~20 МБ у Gemini), base64 раздувает его на треть. */
const MAX_VIDEO_BYTES = 14 * 1024 * 1024

const NO_USAGE = { inputTokens: 0, outputTokens: 0 }

const DEFAULT_TYPE: Record<MediaKind, string> = {
  voice: "audio/mp4",
  photo: "image/jpeg",
  video: "video/mp4",
}
const TYPE_PREFIX: Record<MediaKind, string> = { voice: "audio/", photo: "image/", video: "video/" }

/** Метка без модели: сохраняем её, язык ответа — по словам человека, если они есть. */
function mark(stored: string, words: string, query = words): MediaText {
  return { ok: true, stored, query, languageHint: words, usage: NO_USAGE }
}

async function readFile(
  kind: MediaKind,
  url: string | undefined,
  caption: string,
  lang: ReturnType<typeof resolveLang>,
): Promise<MediaText> {
  if (!url) throw new MediaError("failed")
  const { bytes, contentType } = await downloadCapped(
    url,
    kind === "video" ? MAX_VIDEO_BYTES : MAX_BYTES,
    META_CDN_HOST,
  )
  const type = contentType?.split(";")[0]?.trim().toLowerCase()
  const res = await fileToMediaText({
    kind,
    data: bytes,
    mediaType: type?.startsWith(TYPE_PREFIX[kind]) ? type : DEFAULT_TYPE[kind],
    caption,
    lang,
  })
  // Язык ответа — по словам человека. Расшифровка голосового — его слова, а
  // описание фото или видео написано на языке агента: по нему клиенту, который
  // писал по-русски, ушёл бы ответ по-узбекски. Нет слов — пустая подсказка,
  // и воркер берёт язык из прошлых сообщений клиента, как для стикера.
  return res.ok && kind !== "voice" ? { ...res, languageHint: caption } : res
}

/** Картинка пересланного поста; не картинка или не открылась — только подпись. */
async function describePostPicture(
  url: string | undefined,
  lang: ReturnType<typeof resolveLang>,
): Promise<Extract<MediaText, { ok: true }> | null> {
  if (!url) return null
  const { bytes, contentType } = await downloadCapped(url, MAX_BYTES, META_CDN_HOST).catch(() => ({
    bytes: null,
    contentType: null,
  }))
  if (!bytes || !contentType?.toLowerCase().startsWith("image/")) return null
  const res = await fileToMediaText({
    kind: "photo",
    data: bytes,
    mediaType: contentType.split(";")[0]?.trim() || "image/jpeg",
    caption: "",
    lang,
  }).catch(() => null)
  return res?.ok === true ? res : null
}

export async function instagramMediaToText(
  d: InstagramInboundPayload,
  agentLang?: string | null,
): Promise<MediaText> {
  const a = d.attachment
  const words = d.text.trim()
  if (!a) {
    return d.storyReply && words
      ? mark(`${IG_MARK.storyReply} ${words}`, words)
      : { ok: false, reason: "unsupported" }
  }

  const caption = a.title?.trim() ?? ""
  // Язык — только по словам человека. Подпись поста или рилса написал бизнес:
  // по узбекской подписи детектор решил «английский», и ответ ушёл по-английски.
  const lang = detectReplyLanguage(words) ?? resolveLang(undefined, agentLang)
  const withWords = (s: string) => (words ? `${s}\n${words}` : s)

  try {
    switch (a.kind) {
      case "voice":
      case "photo":
      case "video":
        return await readFile(a.kind, a.url, words, lang)
      case "sticker":
        return mark(withWords(caption || IG_MARK.sticker), words)
      case "story_mention":
        return mark(withWords(IG_MARK.storyMention), words)
      case "reel": {
        // Видео рилса не качаем: долго и дорого, а подпись обычно уже называет товар.
        const stored = withWords([IG_MARK.reel, caption].filter(Boolean).join(" "))
        return mark(stored, words, [words, caption].filter(Boolean).join("\n"))
      }
      case "post": {
        const head = [IG_MARK.post, caption].filter(Boolean).join(" ")
        const picture = await describePostPicture(a.url, lang)
        const stored = withWords(picture ? `${head}\n${picture.stored}` : head)
        const query = [words, caption, picture?.query].filter(Boolean).join("\n")
        return {
          ok: true,
          stored,
          query,
          languageHint: words,
          usage: picture?.usage ?? NO_USAGE,
        }
      }
      case "file":
        return { ok: false, reason: "unsupported" }
    }
  } catch (e) {
    const reason = e instanceof MediaError ? e.reason : "failed"
    // Ссылку CDN в лог не пишем: в ней подпись доступа к файлу клиента.
    console.warn(
      `[queue] instagram ${a.kind} не превратилось в текст (${reason}). workspace=${d.workspaceId} account=${d.accountId}`,
      e instanceof MediaError ? "" : e instanceof Error ? e.name : "unknown",
    )
    return { ok: false, reason }
  }
}
