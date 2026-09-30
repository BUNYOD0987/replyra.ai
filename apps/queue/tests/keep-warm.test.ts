import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { type WarmReporter, keepWarm, resetKeepWarmState, warmWeb } from "../src/services/keep-warm"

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
    expect(await warmWeb("http://localhost:3100")).toEqual({ pages: 0, failed: [] })
    expect(calls).toBe(0)
  })

  test("открывает главную на трёх языках и вход, называет неоткрывшиеся", async () => {
    const seen: string[] = []
    globalThis.fetch = (async (url: string) => {
      seen.push(url)
      return new Response("ok", { status: url.endsWith("/en") ? 500 : 200 })
    }) as unknown as typeof fetch
    expect(await warmWeb("https://replyra.example/")).toEqual({
      pages: 4,
      failed: ["/en: HTTP 500"],
    })
    expect(seen.sort()).toEqual(
      ["/en", "/ru", "/ru/login", "/uz"].map((p) => `https://replyra.example${p}`).sort(),
    )
  })

  test("сбой сети не роняет задачу, а попадает в итог с причиной", async () => {
    globalThis.fetch = (async () => {
      throw new Error("ECONNRESET")
    }) as unknown as typeof fetch
    const r = await warmWeb("https://replyra.example")
    expect(r.pages).toBe(4)
    expect(r.failed).toHaveLength(4)
    expect(r.failed[0]).toBe("/ru: ECONNRESET")
  })
})

describe("keepWarm — сообщает о смене состояния, а не о каждом прогоне", () => {
  let events: string[]
  const reporter: WarmReporter = {
    down: (failed) => events.push(`down ${failed.length}`),
    up: () => events.push("up"),
  }
  let siteUp: boolean

  beforeEach(() => {
    resetKeepWarmState()
    events = []
    siteUp = true
    globalThis.fetch = (async () =>
      new Response("x", { status: siteUp ? 200 : 503 })) as unknown as typeof fetch
  })

  test("одиночный сбой — не тревога, два подряд — одна тревога, починка — одно сообщение", async () => {
    siteUp = false
    await keepWarm(reporter, "https://replyra.example")
    expect(events).toEqual([])

    await keepWarm(reporter, "https://replyra.example")
    await keepWarm(reporter, "https://replyra.example")
    await keepWarm(reporter, "https://replyra.example")
    expect(events).toEqual(["down 4"])

    siteUp = true
    await keepWarm(reporter, "https://replyra.example")
    await keepWarm(reporter, "https://replyra.example")
    expect(events).toEqual(["down 4", "up"])
  })

  test("сбой, перемежаемый успехом, тревоги не поднимает", async () => {
    for (const up of [false, true, false, true, false]) {
      siteUp = up
      await keepWarm(reporter, "https://replyra.example")
    }
    expect(events).toEqual([])
  })

  test("локальный стенд (не https) молчит и состояние не трогает", async () => {
    siteUp = false
    await keepWarm(reporter, "https://replyra.example")
    await keepWarm(reporter, "http://localhost:5113")
    await keepWarm(reporter, "https://replyra.example")
    expect(events).toEqual(["down 4"])
  })
})
