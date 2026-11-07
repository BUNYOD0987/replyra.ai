import { expect, test } from "bun:test"
import { parseInstagramComment, parseInstagramMessage } from "../src/services/instagram-webhook"

// Формы событий — из справочника вебхуков Instagram (поле messages):
// attachments[].type + payload { url, title, sticker_id, reel_video_id, ig_post_media_id }.
const ev = (message: Record<string, unknown>) => ({
  sender: { id: "igsid-1" },
  recipient: { id: "biz-1" },
  message: { mid: "m1", ...message },
})
const att = (type: string, payload: Record<string, unknown> = {}) => ({
  attachments: [{ type, payload: { url: `https://lookaside.fbsbx.com/${type}`, ...payload } }],
})

test("plain text stays a text message", () => {
  expect(parseInstagramMessage(ev({ text: "Narxi qancha?" }))).toEqual({ text: "Narxi qancha?" })
})

test("echo, deleted, reactions and empty events are not customer messages", () => {
  expect(parseInstagramMessage(ev({ text: "javob", is_echo: true }))).toBeNull()
  expect(parseInstagramMessage(ev({ text: "oops", is_deleted: true }))).toBeNull()
  expect(parseInstagramMessage(ev({}))).toBeNull()
  // Реакция и «прочитано» приходят без message вовсе.
  expect(parseInstagramMessage({ sender: { id: "s" }, recipient: { id: "r" } })).toBeNull()
})

test("voice, photo and video carry the CDN link for the worker", () => {
  expect(parseInstagramMessage(ev(att("audio")))).toEqual({
    text: "",
    attachment: { kind: "voice", url: "https://lookaside.fbsbx.com/audio" },
  })
  expect(parseInstagramMessage(ev(att("image")))?.attachment?.kind).toBe("photo")
  expect(parseInstagramMessage(ev(att("video")))?.attachment?.kind).toBe("video")
})

test("stickers: sticker_id on an image, like_heart becomes ❤️", () => {
  expect(parseInstagramMessage(ev(att("image", { sticker_id: "369239263222822" })))).toEqual({
    text: "",
    attachment: { kind: "sticker", url: "https://lookaside.fbsbx.com/image" },
  })
  expect(parseInstagramMessage(ev(att("like_heart")))?.attachment).toEqual({
    kind: "sticker",
    url: "https://lookaside.fbsbx.com/like_heart",
    title: "❤️",
  })
  expect(parseInstagramMessage(ev(att("sticker")))?.attachment?.kind).toBe("sticker")
})

test("shared post and reel keep their caption", () => {
  expect(
    parseInstagramMessage(ev(att("ig_reel", { title: "Yangi kolleksiya", reel_video_id: "17" }))),
  ).toEqual({
    text: "",
    attachment: {
      kind: "reel",
      url: "https://lookaside.fbsbx.com/ig_reel",
      title: "Yangi kolleksiya",
    },
  })
  expect(parseInstagramMessage(ev(att("reel")))?.attachment?.kind).toBe("reel")
  expect(parseInstagramMessage(ev(att("share", { title: "Платье" })))?.attachment).toMatchObject({
    kind: "post",
    title: "Платье",
  })
  expect(parseInstagramMessage(ev(att("ig_post")))?.attachment?.kind).toBe("post")
})

test("story mention, story reply, files and unknown types", () => {
  expect(parseInstagramMessage(ev(att("story_mention")))?.attachment?.kind).toBe("story_mention")
  expect(
    parseInstagramMessage(ev({ text: "Qayerda sotiladi?", reply_to: { story: { id: "st1" } } })),
  ).toEqual({ text: "Qayerda sotiladi?", storyReply: true })
  expect(parseInstagramMessage(ev(att("file")))?.attachment?.kind).toBe("file")
  // Незнакомый тип — не молчим, а просим написать текстом.
  expect(parseInstagramMessage(ev(att("hologram")))?.attachment?.kind).toBe("file")
  expect(parseInstagramMessage(ev({ is_unsupported: true }))?.attachment?.kind).toBe("file")
})

test("only https links on the Meta CDN are passed on to the worker", () => {
  const res = parseInstagramMessage(ev(att("image", { url: "http://evil.example/x" })))
  expect(res?.attachment).toEqual({ kind: "photo" })
  const internal = parseInstagramMessage(ev(att("audio", { url: "https://redis.internal/x" })))
  expect(internal?.attachment).toEqual({ kind: "voice" })
  const lookalike = parseInstagramMessage(ev(att("image", { url: "https://evilfbsbx.com/x" })))
  expect(lookalike?.attachment).toEqual({ kind: "photo" })
  // l.instagram.com — открытый редиректор, а не файловый CDN.
  const redirector = parseInstagramMessage(
    ev(att("image", { url: "https://l.instagram.com/?u=http%3A%2F%2F169.254.169.254%2F" })),
  )
  expect(redirector?.attachment).toEqual({ kind: "photo" })
  const cdn = parseInstagramMessage(
    ev(att("image", { url: "https://scontent.cdninstagram.com/a.jpg" })),
  )
  expect(cdn?.attachment?.url).toBe("https://scontent.cdninstagram.com/a.jpg")
})

// Поле comments: entry.id — сам аккаунт, value.from — тот, кто прокомментировал.
const comment = (value: Record<string, unknown>) => ({
  field: "comments",
  value: { id: "c-1", text: "Narxi qancha?", from: { id: "user-9", username: "aziza" }, ...value },
})

test("a customer's comment becomes a question with its comment id", () => {
  expect(parseInstagramComment(comment({}), "biz-1")).toEqual({
    commentId: "c-1",
    senderId: "user-9",
    senderName: "aziza",
    text: "Narxi qancha?",
  })
})

test("the account's own comments and replies are skipped — no talking to itself", () => {
  expect(parseInstagramComment(comment({ from: { id: "biz-1" } }), "biz-1")).toBeNull()
})

test("other fields and empty comments are not questions", () => {
  expect(parseInstagramComment({ ...comment({}), field: "mentions" }, "biz-1")).toBeNull()
  expect(parseInstagramComment(comment({ text: "   " }), "biz-1")).toBeNull()
})
