import { expect, test } from "bun:test"
import { streamText } from "ai"
import { MockLanguageModelV3 } from "ai/test"
import { readReplyStream } from "../src/lib/reply-stream"

// Настоящий streamText над заглушкой модели: проверяем поведение самого SDK,
// а не наше представление о нём — именно оно и подвело (textStream молчал).
function run(mode: "ok" | "throw-at-start" | "error-part") {
  const model = new MockLanguageModelV3({
    doStream: async () => {
      if (mode === "throw-at-start") throw new Error("gateway: insufficient credits")
      return {
        stream: new ReadableStream({
          start(c) {
            c.enqueue({ type: "stream-start", warnings: [] })
            if (mode === "ok") {
              c.enqueue({ type: "text-start", id: "1" })
              c.enqueue({ type: "text-delta", id: "1", delta: "Salom" })
              c.enqueue({ type: "text-delta", id: "1", delta: "!" })
              c.enqueue({ type: "text-end", id: "1" })
              c.enqueue({
                type: "finish",
                finishReason: { unified: "stop", raw: "stop" },
                usage: {
                  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 2, text: 2, reasoning: 0 },
                },
              })
            } else {
              c.enqueue({ type: "error", error: new Error("mid-stream boom") })
            }
            c.close()
          },
        }),
      }
    },
  })
  return streamText({ model, prompt: "hi", onError: () => {} })
}

test("обычный ответ: текст по кусочкам, ошибки нет", async () => {
  const chunks: string[] = []
  const { full, failure } = await readReplyStream(run("ok").fullStream, (t) => chunks.push(t))
  expect(full).toBe("Salom!")
  expect(chunks).toEqual(["Salom", "!"])
  expect(failure).toBeNull()
})

test("отказ шлюза на старте — ловится, а не пустой ответ", async () => {
  const { full, failure } = await readReplyStream(run("throw-at-start").fullStream, () => {})
  expect(full).toBe("")
  expect((failure as Error).message).toContain("insufficient credits")
})

test("ошибка посреди ответа — ловится", async () => {
  const { failure } = await readReplyStream(run("error-part").fullStream, () => {})
  expect((failure as Error).message).toContain("mid-stream boom")
})

test("textStream в этой версии SDK ошибку глотает — поэтому и нужен fullStream", async () => {
  // Если SDK однажды начнёт бросать из textStream, этот тест упадёт — тогда
  // можно пересмотреть обходной путь. Пока он фиксирует, почему он есть.
  let text = ""
  for await (const d of run("throw-at-start").textStream) text += d
  expect(text).toBe("")
})
