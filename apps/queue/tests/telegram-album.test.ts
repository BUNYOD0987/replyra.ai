import { afterAll, beforeEach, expect, mock, test } from "bun:test"
import type { TelegramInboundPayload } from "@replyra/queues"

// Скачивание и модель проверяются в telegram-media.test.ts; здесь — сборка альбома.
type MediaResult = Awaited<ReturnType<typeof import("../src/services/telegram-media").mediaToText>>
const mediaCalls: TelegramInboundPayload[] = []
let mediaFor: (d: TelegramInboundPayload) => MediaResult = (d) => ({
  ok: true,
  stored: `📷 Фото ${d.media?.fileId}`,
  query: `Фото ${d.media?.fileId}`,
  languageHint: `Фото ${d.media?.fileId}`,
  usage: { inputTokens: 900, outputTokens: 10 },
})
mock.module("../src/services/telegram-media", () => ({
  mediaToText: async (d: TelegramInboundPayload) => {
    mediaCalls.push(d)
    return mediaFor(d)
  },
}))

const { connection } = await import("../src/redis")
const { MAX_ALBUM_READ, albumJobId, albumToText, mergeAlbum, stashAlbumPart, takeAlbum } =
  await import("../src/services/telegram-album")

const photo = (n: number, over: Partial<TelegramInboundPayload> = {}): TelegramInboundPayload => ({
  botId: "b1",
  workspaceId: "w1",
  agentId: "a1",
  chatId: "555",
  text: "",
  kind: "media",
  mediaKind: "photo",
  media: { fileId: `p${n}`, mimeType: "image/jpeg" },
  mediaGroupId: "g1",
  messageId: 100 + n,
  ...over,
})

beforeEach(() => {
  mediaCalls.length = 0
  mediaFor = (d) => ({
    ok: true,
    stored: `📷 Фото ${d.media?.fileId}`,
    query: `Фото ${d.media?.fileId}`,
    languageHint: `Фото ${d.media?.fileId}`,
    usage: { inputTokens: 900, outputTokens: 10 },
  })
})

test("album job id: one per album, three segments as BullMQ requires", () => {
  const id = albumJobId(photo(1))
  expect(id).toBe("tgalb:b1:555_g1")
  expect(id.split(":")).toHaveLength(3)
  expect(albumJobId(photo(2))).toBe(id)
  expect(albumJobId(photo(1, { mediaGroupId: "g2" }))).not.toBe(id)
})

test("parts are collected in message order; a retried part is not doubled; a late part is refused", async () => {
  const group = `g-${crypto.randomUUID()}`
  const p = (n: number) => photo(n, { mediaGroupId: group })
  const key = `tg-album:b1:555:${group}`
  try {
    expect(await stashAlbumPart(p(3))).toBe(true)
    expect(await stashAlbumPart(p(1))).toBe(true)
    expect(await stashAlbumPart(p(1))).toBe(true) // повтор задачи
    expect(await stashAlbumPart(p(2))).toBe(true)

    const parts = await takeAlbum(p(1))
    expect(parts.map((x) => x.messageId)).toEqual([101, 102, 103])
    // Повтор задачи альбома после сбоя получает тот же набор.
    expect((await takeAlbum(p(1))).map((x) => x.messageId)).toEqual([101, 102, 103])

    // Альбом уже забран: опоздавшая часть идёт отдельно, в набор не попадает.
    expect(await stashAlbumPart(p(4))).toBe(false)
    expect(await takeAlbum(p(1))).toHaveLength(3)
    expect(await connection.ttl(key)).toBeGreaterThan(0)
  } finally {
    await connection.del(key, `${key}:taken`)
  }
})

test("merge: caption from whichever part has it; media wins, then caption, then fallback", () => {
  const withCaption = [photo(1), photo(2, { text: "Сколько стоит?" }), photo(3)]
  expect(mergeAlbum(withCaption)).toMatchObject({
    kind: "media",
    text: "Сколько стоит?",
    messageId: 101,
  })

  // Видео с подписью + видео: читать нечего — отвечаем на подпись, один раз.
  const videos: TelegramInboundPayload[] = [
    photo(1, { kind: "text", mediaKind: "video", media: undefined, text: "Есть в чёрном?" }),
    photo(2, { kind: "unsupported", mediaKind: "video", media: undefined }),
  ]
  expect(mergeAlbum(videos)).toMatchObject({ kind: "text", text: "Есть в чёрном?" })

  const silent = [photo(1, { kind: "unsupported", mediaKind: "video", media: undefined })]
  expect(mergeAlbum(silent)).toMatchObject({ kind: "unsupported", mediaKind: "video", text: "" })
})

test("album → one message: every photo described, caption once at the end, tokens summed", async () => {
  const parts = [
    photo(1, { text: "Сколько стоит?" }),
    photo(2),
    photo(3, { kind: "unsupported", mediaKind: "video", media: undefined }),
  ]
  const res = await albumToText(parts, "uz")
  expect(res).toEqual({
    ok: true,
    stored: "📷 Фото p1\n📷 Фото p2\n[video]\nСколько стоит?",
    query: "Сколько стоит?\nФото p1\nФото p2",
    languageHint: "Сколько стоит?",
    usage: { inputTokens: 1800, outputTokens: 20 },
  })
  // Подпись не повторяется в описании каждого фото.
  expect(mediaCalls.map((d) => d.text)).toEqual(["", ""])
})

test("album: at most MAX_ALBUM_READ photos go to the model, the rest are marked", async () => {
  const parts = Array.from({ length: MAX_ALBUM_READ + 2 }, (_, i) => photo(i + 1))
  const res = await albumToText(parts, "ru")
  expect(mediaCalls).toHaveLength(MAX_ALBUM_READ)
  expect(res.ok && res.stored.split("\n").filter((l) => l === "[photo]")).toHaveLength(2)
})

test("album: nothing readable → the reason, so the worker answers the caption or explains", async () => {
  mediaFor = () => ({ ok: false, reason: "too_large" })
  expect(await albumToText([photo(1), photo(2)], "ru")).toEqual({
    ok: false,
    reason: "too_large",
  })

  // Одно фото не открылось — остальные всё равно описаны, а оно отмечено.
  mediaFor = (d) =>
    d.media?.fileId === "p1"
      ? { ok: false, reason: "failed" }
      : {
          ok: true,
          stored: "📷 Синее платье",
          query: "Синее платье",
          languageHint: "Синее платье",
          usage: { inputTokens: 900, outputTokens: 10 },
        }
  const res = await albumToText([photo(1), photo(2)], "ru")
  expect(res.ok && res.stored).toBe("[photo]\n📷 Синее платье")
})

afterAll(async () => {
  await connection.quit()
})
