import { afterEach, describe, expect, test } from "bun:test"
import { warmWeb } from "../src/services/keep-warm"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

describe("warmWeb", () => {
  test("локальный адрес не будит — dev-серверу подогрев не нужен", async () => {
    let calls = 0
    globalThis.fetch = (async () => {
      calls++
      return new Response("ok")
    }) as unknown as typeof fetch
    expect(await warmWeb("http://localhost:3100")).toBe(0)
    expect(calls).toBe(0)
  })

  test("открывает главную на трёх языках и вход, считает успешные", async () => {
    const seen: string[] = []
    globalThis.fetch = (async (url: string) => {
      seen.push(url)
      return new Response("ok", { status: url.endsWith("/en") ? 500 : 200 })
    }) as unknown as typeof fetch
    expect(await warmWeb("https://replyra.example/")).toBe(3)
    expect(seen.sort()).toEqual(
      ["/en", "/ru", "/ru/login", "/uz"].map((p) => `https://replyra.example${p}`).sort(),
    )
  })

  test("сбой сети не роняет задачу", async () => {
    globalThis.fetch = (async () => {
      throw new Error("ECONNRESET")
    }) as unknown as typeof fetch
    expect(await warmWeb("https://replyra.example")).toBe(0)
  })
})
