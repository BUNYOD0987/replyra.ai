import { beforeEach, expect, mock, test } from "bun:test"
import * as aiActual from "ai"

// Сеть не трогаем: подменяем только вызов модели и запоминаем, какие модели
// и с чем звали.
const calls: Array<{ model: string; text: string; mediaType: string }> = []
let answers: Array<string | Error> = []
mock.module("ai", () => ({
  ...aiActual,
  generateText: async (opts: {
    model: string
    messages: Array<{ content: Array<{ text?: string; mediaType?: string }> }>
  }) => {
    const [instruction, file] = opts.messages[0]?.content ?? []
    calls.push({
      model: opts.model,
      text: instruction?.text ?? "",
      mediaType: file?.mediaType ?? "",
    })
    const next = answers.shift()
    if (next instanceof Error) throw next
    return { text: next ?? "", usage: { inputTokens: 10, outputTokens: 2 } }
  },
}))

const { understandMedia } = await import("../src/media")
const voice = { kind: "voice" as const, data: new Uint8Array([1]), mediaType: "audio/ogg" }

beforeEach(() => {
  calls.length = 0
  answers = []
})

test("NO_SPEECH in any spelling → empty text, not a transcript", async () => {
  for (const said of ["NO_SPEECH", "no speech.", " No-Speech ", "`NO_SPEECH`"]) {
    answers = [said]
    expect((await understandMedia({ ...voice, lang: "ru" })).text).toBe("")
  }
  answers = ["Нет, спасибо, speech не нужен"]
  expect((await understandMedia({ ...voice, lang: "ru" })).text).toBe(
    "Нет, спасибо, speech не нужен",
  )
})

test("voice has no fallback model: a failure is a failure, not an invented transcript", async () => {
  // Запасная gemini-3-flash на тишине выдумывала речь — лучше честная ошибка.
  answers = [new Error("gateway 503")]
  await expect(understandMedia({ ...voice, lang: "uz" })).rejects.toThrow("gateway 503")
  expect(calls.map((c) => c.model)).toEqual(["google/gemini-3.1-flash-lite"])
})

test("photo retries on another Gemini and asks for the customer's language", async () => {
  answers = [new Error("timeout"), "Mijoz Payme chekini yubordi: 250 000 soʻm."]
  const res = await understandMedia({
    kind: "photo",
    data: new Uint8Array([1]),
    mediaType: "image/jpeg",
    lang: "uz",
  })
  expect(res.text).toBe("Mijoz Payme chekini yubordi: 250 000 soʻm.")
  expect(calls.map((c) => c.model)).toEqual([
    "google/gemini-3.1-flash-lite",
    "google/gemini-3-flash",
  ])
  expect(calls[1]?.text).toContain("Uzbek (Latin script)")
  expect(calls[1]?.text).toContain("never state that a payment is confirmed")
  expect(calls[1]?.mediaType).toBe("image/jpeg")
})

test("video: described in the customer's language, speech never invented, no fallback", async () => {
  answers = ["Qizil koʻylak, narxi 180 000 soʻm deb yozilgan."]
  const res = await understandMedia({
    kind: "video",
    data: new Uint8Array([1]),
    mediaType: "video/mp4",
    lang: "uz",
  })
  expect(res.text).toBe("Qizil koʻylak, narxi 180 000 soʻm deb yozilgan.")
  expect(calls[0]?.text).toContain("Uzbek (Latin script)")
  expect(calls[0]?.text).toContain("do not invent")
  expect(calls[0]?.mediaType).toBe("video/mp4")

  // Как у голосового: запасная модель выдумывала речь — честная ошибка лучше.
  calls.length = 0
  answers = [new Error("gateway 503")]
  await expect(
    understandMedia({
      kind: "video",
      data: new Uint8Array([1]),
      mediaType: "video/mp4",
      lang: "ru",
    }),
  ).rejects.toThrow("gateway 503")
  expect(calls.map((c) => c.model)).toEqual(["google/gemini-3.1-flash-lite"])
})
