import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test"
import * as aiActual from "@replyra/ai"
import * as schema from "@replyra/db/schema"
import type { TelegramInboundPayload } from "@replyra/queues"
import * as sharedActual from "@replyra/shared"

mock.module("@replyra/db", () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => [{ token: "encrypted" }] }) }),
    }),
  },
  schema,
}))
mock.module("@replyra/shared", () => ({ ...sharedActual, decryptSecret: () => "SECRET-TOKEN" }))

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

// Bot API: getFile → путь, затем сам файл.
const fetched: string[] = []
let fileSize = 26_000
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = String(input)
  fetched.push(url)
  if (url.includes("/getFile?")) {
    return Response.json({
      ok: true,
      result: { file_path: "voice/file_1.oga", file_size: fileSize },
    })
  }
  return new Response(new Uint8Array([1, 2, 3]))
}) as typeof fetch
afterAll(() => {
  globalThis.fetch = realFetch
})

const { mediaToText } = await import("../src/services/telegram-media")
const { mediaFailureReply, mediaTranscript } = await import("../src/services/media-replies")

const voice = (over: Partial<TelegramInboundPayload> = {}): TelegramInboundPayload => ({
  botId: "b1",
  workspaceId: "w1",
  agentId: "a1",
  chatId: "555",
  text: "",
  kind: "media",
  mediaKind: "voice",
  media: { fileId: "v1", mimeType: "audio/ogg", durationSec: 7 },
  ...over,
})

beforeEach(() => {
  understandCalls.length = 0
  fetched.length = 0
  fileSize = 26_000
  understand = async () => ({
    text: "Сколько стоит синее платье?",
    usage: { inputTokens: 170, outputTokens: 20 },
  })
})

test("voice: file from Bot API → transcript with 🎤, query without it", async () => {
  const res = await mediaToText(voice())
  expect(res).toEqual({
    ok: true,
    stored: "🎤 Сколько стоит синее платье?",
    query: "Сколько стоит синее платье?",
    languageHint: "Сколько стоит синее платье?",
    usage: { inputTokens: 170, outputTokens: 20 },
  })
  expect(fetched[0]).toContain("/botSECRET-TOKEN/getFile?file_id=v1")
  expect(fetched[1]).toBe("https://api.telegram.org/file/botSECRET-TOKEN/voice/file_1.oga")
  expect(understandCalls[0]?.kind).toBe("voice")
  expect(understandCalls[0]?.mediaType).toBe("audio/ogg")
  expect([...(understandCalls[0]?.data ?? [])]).toEqual([1, 2, 3])
})

test("photo + caption: description in the caption's language, caption kept", async () => {
  understand = async () => ({
    text: "Синее платье на вешалке, ценник 250 000 сум.",
    usage: { inputTokens: 1100, outputTokens: 30 },
  })
  const res = await mediaToText(
    voice({
      mediaKind: "photo",
      text: "Есть 44 размер?",
      languageCode: "uz",
      media: { fileId: "p1", mimeType: "image/jpeg" },
    }),
    "uz",
  )
  // Подпись русская — описание тоже по-русски, хотя профиль и агент узбекские:
  // иначе бот ответил бы не на том языке, на котором спросили.
  expect(understandCalls[0]?.lang).toBe("ru")
  expect(understandCalls[0]?.mediaType).toBe("image/jpeg")
  expect(res.ok && res.stored).toBe(
    "📷 Синее платье на вешалке, ценник 250 000 сум.\nЕсть 44 размер?",
  )
  expect(res.ok && res.query).toBe("Есть 44 размер?\nСинее платье на вешалке, ценник 250 000 сум.")
  expect(res.ok && res.languageHint).toBe("Есть 44 размер?")
})

test("photo without caption: description language from the Telegram profile", async () => {
  await mediaToText(voice({ mediaKind: "photo", languageCode: "en", media: { fileId: "p2" } }))
  expect(understandCalls[0]?.lang).toBe("en")
  expect(understandCalls[0]?.mediaType).toBe("image/jpeg")
})

test("too long voice is refused before downloading anything", async () => {
  const res = await mediaToText(voice({ media: { fileId: "v2", durationSec: 301 } }))
  expect(res).toEqual({ ok: false, reason: "too_long" })
  expect(fetched).toHaveLength(0)
  expect(understandCalls).toHaveLength(0)
})

test("file bigger than 10 MB by getFile → too_large, model not called", async () => {
  fileSize = 11 * 1024 * 1024
  expect(await mediaToText(voice())).toEqual({ ok: false, reason: "too_large" })
  expect(understandCalls).toHaveLength(0)
})

test("silence → no_speech; model failure → failed, token never logged", async () => {
  understand = async () => ({ text: "", usage: { inputTokens: 1, outputTokens: 0 } })
  expect(await mediaToText(voice())).toEqual({ ok: false, reason: "no_speech" })

  understand = async () => {
    throw new Error("gateway down https://api.telegram.org/botSECRET-TOKEN/")
  }
  const warn = spyOn(console, "warn").mockImplementation(() => {})
  expect(await mediaToText(voice())).toEqual({ ok: false, reason: "failed" })
  expect(JSON.stringify(warn.mock.calls)).not.toContain("SECRET-TOKEN")
  warn.mockRestore()
})

test("not a bot, or no file → unsupported without any network", async () => {
  expect(await mediaToText(voice({ botId: undefined, accountId: "acc" }))).toEqual({
    ok: false,
    reason: "unsupported",
  })
  expect(await mediaToText(voice({ mediaKind: "sticker" }))).toEqual({
    ok: false,
    reason: "unsupported",
  })
  expect(fetched).toHaveLength(0)
})

test("fallback replies are localized; transcript format", () => {
  expect(mediaFailureReply("unsupported", "uz")).toContain("matnli")
  expect(mediaFailureReply("too_long", "ru")).toContain("5 минут")
  expect(mediaFailureReply("no_speech", "en")).toContain("voice message")
  expect(mediaTranscript("voice", "salom")).toBe("🎤 salom")
  expect(mediaTranscript("photo", "chek", "  ")).toBe("📷 chek")
})
