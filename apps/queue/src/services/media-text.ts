/**
 * Общая часть «вложение → текст» для каналов. Каналы отличаются только тем,
 * где взять файл: Telegram — у Bot API по fileId (в адресе токен бота),
 * Instagram — по ссылке CDN Meta из вебхука. Дальше одинаково: скачать с
 * потолком размера, отдать модели, оформить «🎤 / 📷 / 🎬» для переписки.
 */
import { type MediaKind, type MediaLang, understandMedia } from "@replyra/ai"
import { type MediaFailure, mediaTranscript } from "./media-replies"

export type MediaText =
  | {
      ok: true
      /** Что сохраняем в переписку: значок + расшифровка/описание (+ подпись). */
      stored: string
      /** По чему искать в базе знаний — без значка. */
      query: string
      /** По чему определять язык ответа: слова человека, а не описание, если они есть. */
      languageHint: string
      usage: { inputTokens: number; outputTokens: number }
    }
  | { ok: false; reason: MediaFailure }

export class MediaError extends Error {
  constructor(readonly reason: MediaFailure) {
    super(reason)
  }
}

const FETCH_TIMEOUT_MS = 20_000
/** CDN Meta отдаёт файл с одного-двух перенаправлений; больше — не файл, а петля. */
const MAX_REDIRECTS = 3

function isAllowedUrl(raw: string, allowedHost: RegExp): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === "https:" && allowedHost.test(u.hostname)
  } catch {
    return false
  }
}

/**
 * Скачать файл, не держа в памяти больше `maxBytes`: заголовку content-length
 * CDN может не прислать, поэтому считаем байты по ходу чтения. Адрес в ошибку
 * не попадает (у Telegram в нём токен бота) — наружу только код причины.
 *
 * Перенаправления — вручную, и каждый адрес сверяется с `allowedHost`: сам
 * fetch прошёл бы до 20 редиректов куда угодно, в том числе на внутренние
 * адреса сервера, а проверка ссылки в вебхуке видит только первый из них.
 */
export async function downloadCapped(
  url: string,
  maxBytes: number,
  allowedHost: RegExp,
): Promise<{ bytes: Uint8Array; contentType: string | null }> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  let target = url
  let res: Response | null = null
  for (let hop = 0; ; hop++) {
    if (!isAllowedUrl(target, allowedHost)) throw new MediaError("failed")
    res = await fetch(target, { redirect: "manual", signal }).catch(() => null)
    if (!res || res.status < 300 || res.status >= 400) break
    await res.body?.cancel().catch(() => {})
    const location = res.headers.get("location")
    if (!location || hop >= MAX_REDIRECTS) throw new MediaError("failed")
    target = URL.canParse(location, target) ? new URL(location, target).toString() : ""
  }
  if (!res?.ok) throw new MediaError("failed")
  if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new MediaError("too_large")
  const contentType = res.headers.get("content-type")
  if (!res.body) return { bytes: new Uint8Array(await res.arrayBuffer()), contentType }

  const reader = res.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw new MediaError("failed")
    })
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel().catch(() => {})
      throw new MediaError("too_large")
    }
    parts.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.byteLength
  }
  return { bytes, contentType }
}

/** Файл уже скачан → модель → текст для переписки. Пустой ответ модели — сбой с причиной. */
export async function fileToMediaText(args: {
  kind: MediaKind
  data: Uint8Array
  mediaType: string
  caption: string
  lang: MediaLang
}): Promise<MediaText> {
  const { text, usage } = await understandMedia({
    kind: args.kind,
    data: args.data,
    mediaType: args.mediaType,
    lang: args.lang,
  })
  if (!text) return { ok: false, reason: args.kind === "voice" ? "no_speech" : "failed" }
  const caption = args.caption.trim()
  return {
    ok: true,
    stored: mediaTranscript(args.kind, text, caption),
    query: caption ? `${caption}\n${text}` : text,
    languageHint: caption || text,
    usage,
  }
}
