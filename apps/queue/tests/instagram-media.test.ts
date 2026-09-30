import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test"
import * as aiActual from "@replyra/ai"
import type { InstagramInboundPayload } from "@replyra/queues"

type Understand = typeof aiActual.understandMedia
const understandCalls: Parameters<Understand>[0][] = []
let understand: Understand = async () => ({
  text: "Сколько стоит синее платье?",
  usage: { inputTokens: 170, outputTokens: 20 },
})
mock.module("@replyra/ai", () => ({
  ...aiActual,
  understandMedia: async (args: Parameters<Understand>[0]) => {
    understandCalls.push(args)
    return understand(args)
  },
}))

// CDN Meta: отдаём байты с нужным content-type; размер и сбой — по флагам.
const fetched: string[] = []
let contentType = "audio/mp4"
let body: Uint8Array = new Uint8Array([1, 2, 3])
let cdnStatus = 200
// Адрес → куда он перенаправляет (302). Настоящий lookaside.fbsbx.com отдаёт файл через fbcdn.
let redirects: Record<string, string> = {}
// Как просили редирект: сам fetch должен их не проходить — каждый адрес проверяет наш код.
const redirectModes: unknown[] = []
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  fetched.push(String(input))
  redirectModes.push(init?.redirect)
  const to = redirects[String(input)]
  if (to) return new Response(null, { status: 302, headers: { location: to } })
  return new Response(body, { status: cdnStatus, headers: { "content-type": contentType } })
}) as typeof fetch
afterAll(() => {
  globalThis.fetch = realFetch
})

const { instagramMediaToText } = await import("../src/services/instagram-media")

const CDN = "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1&signature=s"
const msg = (over: Partial<InstagramInboundPayload> = {}): InstagramInboundPayload => ({
  accountId: "acc1",
  workspaceId: "w1",
  agentId: "a1",
  senderId: "igsid-1",
  text: "",
  attachment: { kind: "voice", url: CDN },
  ...over,
})

beforeEach(() => {
  understandCalls.length = 0
  fetched.length = 0
  contentType = "audio/mp4"
  body = new Uint8Array([1, 2, 3])
  cdnStatus = 200
  redirects = {}
  understand = async () => ({
    text: "Сколько стоит синее платье?",
    usage: { inputTokens: 170, outputTokens: 20 },
  })
})

test("voice: CDN file → transcript with 🎤, billed by its tokens", async () => {
  const res = await instagramMediaToText(msg())
  expect(res).toEqual({
    ok: true,
    stored: "🎤 Сколько стоит синее платье?",
    query: "Сколько стоит синее платье?",
    languageHint: "Сколько стоит синее платье?",
    usage: { inputTokens: 170, outputTokens: 20 },
  })
  expect(fetched).toEqual([CDN])
  expect(understandCalls[0]).toMatchObject({ kind: "voice", mediaType: "audio/mp4" })
})

test("photo and video: described in the agent's language when there are no words", async () => {
  contentType = "image/jpeg"
  understand = async () => ({
    text: "Qizil sumka, 320 000 soʻm.",
    usage: { inputTokens: 900, outputTokens: 15 },
  })
  const photo = await instagramMediaToText(msg({ attachment: { kind: "photo", url: CDN } }), "uz")
  expect(photo.ok && photo.stored).toBe("📷 Qizil sumka, 320 000 soʻm.")
  expect(understandCalls[0]).toMatchObject({ kind: "photo", mediaType: "image/jpeg", lang: "uz" })
  // Описание — не слова клиента: язык ответа по нему не определяем, воркер
  // возьмёт его из прошлых сообщений клиента.
  expect(photo.ok && photo.languageHint).toBe("")

  contentType = "video/mp4"
  understand = async () => ({
    text: "Девушка показывает платье.",
    usage: { inputTokens: 3000, outputTokens: 20 },
  })
  const video = await instagramMediaToText(msg({ attachment: { kind: "video", url: CDN } }), "ru")
  expect(video.ok && video.stored).toBe("🎬 Девушка показывает платье.")
  expect(understandCalls[1]).toMatchObject({ kind: "video", mediaType: "video/mp4", lang: "ru" })
  expect(video.ok && video.languageHint).toBe("")

  // Со словами язык ответа — по словам, а не по описанию.
  const worded = await instagramMediaToText(
    msg({ text: "Bu qancha turadi?", attachment: { kind: "video", url: CDN } }),
    "ru",
  )
  expect(worded.ok && worded.languageHint).toBe("Bu qancha turadi?")
})

test("CDN without a usable content-type: a sane default per kind", async () => {
  contentType = "application/octet-stream"
  await instagramMediaToText(msg())
  await instagramMediaToText(msg({ attachment: { kind: "photo", url: CDN } }))
  expect(understandCalls.map((c) => c.mediaType)).toEqual(["audio/mp4", "image/jpeg"])
})

test("sticker and ❤️: no model, no download — a mark the agent answers by meaning", async () => {
  expect(await instagramMediaToText(msg({ attachment: { kind: "sticker", url: CDN } }))).toEqual({
    ok: true,
    stored: "[sticker]",
    query: "",
    languageHint: "",
    usage: { inputTokens: 0, outputTokens: 0 },
  })
  const heart = await instagramMediaToText(msg({ attachment: { kind: "sticker", title: "❤️" } }))
  expect(heart.ok && heart.stored).toBe("❤️")
  expect(fetched).toHaveLength(0)
  expect(understandCalls).toHaveLength(0)
})

test("story mention and story reply", async () => {
  const mention = await instagramMediaToText(
    msg({ attachment: { kind: "story_mention", url: CDN } }),
  )
  expect(mention.ok && mention.stored).toBe("[story mention]")

  const reply = await instagramMediaToText(
    msg({ attachment: undefined, storyReply: true, text: "Bu qancha turadi?" }),
  )
  expect(reply).toEqual({
    ok: true,
    stored: "↩️ [story reply] Bu qancha turadi?",
    query: "Bu qancha turadi?",
    languageHint: "Bu qancha turadi?",
    usage: { inputTokens: 0, outputTokens: 0 },
  })
  expect(fetched).toHaveLength(0)
})

test("shared reel: the caption is what the agent works from", async () => {
  const res = await instagramMediaToText(
    msg({ attachment: { kind: "reel", url: CDN, title: "Yangi kuzgi kolleksiya — 250 000 soʻm" } }),
  )
  expect(res).toEqual({
    ok: true,
    stored: "🔗 [reel] Yangi kuzgi kolleksiya — 250 000 soʻm",
    query: "Yangi kuzgi kolleksiya — 250 000 soʻm",
    // Подпись — слова бизнеса, а не клиента: язык ответа по ней не определяем
    // (gemini-3-flash ответил на узбекскую подпись по-английски).
    languageHint: "",
    usage: { inputTokens: 0, outputTokens: 0 },
  })
  // Видео рилса не качаем: долго, дорого, а подпись обычно уже называет товар.
  expect(fetched).toHaveLength(0)
})

test("shared post: caption plus a description of its picture", async () => {
  contentType = "image/jpeg"
  understand = async () => ({
    text: "Чёрные кроссовки, ценник 540 000.",
    usage: { inputTokens: 800, outputTokens: 12 },
  })
  const res = await instagramMediaToText(
    msg({ attachment: { kind: "post", url: CDN, title: "Новинка сезона" } }),
    "ru",
  )
  expect(res).toEqual({
    ok: true,
    stored: "🔗 [post] Новинка сезона\n📷 Чёрные кроссовки, ценник 540 000.",
    query: "Новинка сезона\nЧёрные кроссовки, ценник 540 000.",
    languageHint: "",
    usage: { inputTokens: 800, outputTokens: 12 },
  })
})

test("shared post whose picture can't be read still reaches the agent — never silence", async () => {
  cdnStatus = 403
  const res = await instagramMediaToText(msg({ attachment: { kind: "post", url: CDN } }))
  expect(res).toEqual({
    ok: true,
    stored: "🔗 [post]",
    query: "",
    languageHint: "",
    usage: { inputTokens: 0, outputTokens: 0 },
  })

  // Ссылка на видео вместо картинки — описывать нечего, но пост всё равно дошёл.
  cdnStatus = 200
  contentType = "video/mp4"
  const videoPost = await instagramMediaToText(
    msg({ attachment: { kind: "post", url: CDN, title: "Sale" } }),
  )
  expect(videoPost.ok && videoPost.stored).toBe("🔗 [post] Sale")
  expect(understandCalls).toHaveLength(0)
})

test("failures: no link, too big, silence, model down, files", async () => {
  expect(await instagramMediaToText(msg({ attachment: { kind: "voice" } }))).toEqual({
    ok: false,
    reason: "failed",
  })

  body = new Uint8Array(10 * 1024 * 1024 + 1)
  expect(await instagramMediaToText(msg())).toEqual({ ok: false, reason: "too_large" })
  expect(understandCalls).toHaveLength(0)
  body = new Uint8Array([1])

  understand = async () => ({ text: "", usage: { inputTokens: 1, outputTokens: 0 } })
  expect(await instagramMediaToText(msg())).toEqual({ ok: false, reason: "no_speech" })

  understand = async () => {
    throw new Error("gateway 503")
  }
  const warn = spyOn(console, "warn").mockImplementation(() => {})
  expect(await instagramMediaToText(msg())).toEqual({ ok: false, reason: "failed" })
  // В логе нет подписанной ссылки CDN.
  expect(JSON.stringify(warn.mock.calls)).not.toContain("signature")
  warn.mockRestore()

  expect(await instagramMediaToText(msg({ attachment: { kind: "file", url: CDN } }))).toEqual({
    ok: false,
    reason: "unsupported",
  })
})

test("a video up to 14 MB is read; a voice or photo over 10 MB is not", async () => {
  contentType = "video/mp4"
  body = new Uint8Array(12 * 1024 * 1024)
  const res = await instagramMediaToText(msg({ attachment: { kind: "video", url: CDN } }))
  expect(res.ok).toBe(true)
})

test("redirects: followed only within the Meta CDN, never to an internal address", async () => {
  const FILE = "https://scontent-hel3-1.xx.fbcdn.net/v/t1/voice.mp4?oh=1"
  redirectModes.length = 0
  redirects = { [CDN]: FILE }
  expect((await instagramMediaToText(msg())).ok).toBe(true)
  expect(fetched).toEqual([CDN, FILE])

  const warn = spyOn(console, "warn").mockImplementation(() => {})
  // Облачные метаданные сервера, http, чужой хост — дальше первого адреса не идём.
  for (const to of [
    "http://169.254.169.254/latest/meta-data/",
    "http://scontent.fbcdn.net/a.mp4",
    "https://evil.example/a.mp4",
    "/relative-but-fine-host",
  ]) {
    fetched.length = 0
    redirects = { [CDN]: to }
    const res = await instagramMediaToText(msg())
    if (to.startsWith("/")) {
      // Относительный адрес остаётся на том же CDN — это законный редирект.
      expect(res.ok).toBe(true)
      continue
    }
    expect(res).toEqual({ ok: false, reason: "failed" })
    expect(fetched).toEqual([CDN])
  }

  // Петля редиректов внутри CDN обрывается.
  fetched.length = 0
  redirects = { [CDN]: CDN }
  expect(await instagramMediaToText(msg())).toEqual({ ok: false, reason: "failed" })
  expect(fetched).toHaveLength(4)
  warn.mockRestore()
  expect(understandCalls).toHaveLength(2)
  // Ни один запрос не отдан на откуп автоматическим редиректам fetch.
  expect(redirectModes.length).toBeGreaterThan(0)
  expect(redirectModes.every((m) => m === "manual")).toBe(true)
})
