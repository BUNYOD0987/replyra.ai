import { describe, expect, test } from "bun:test"
import { META_TEXT_LIMIT, TELEGRAM_TEXT_LIMIT, chunkText } from "../src/chunk"

describe("chunkText", () => {
  test("returns the text untouched when it fits", () => {
    expect(chunkText("salom", 10)).toEqual(["salom"])
  })

  test("returns a single chunk exactly at the limit", () => {
    const text = "a".repeat(10)
    expect(chunkText(text, 10)).toEqual([text])
  })

  test("never emits a chunk over the limit", () => {
    const text = "lorem ipsum dolor sit amet ".repeat(500)
    for (const c of chunkText(text, 100)) {
      expect(c.length).toBeLessThanOrEqual(100)
    }
  })

  test("splits on a space rather than mid-word", () => {
    // 12 chars, limit 10 — must break at the space, not inside "world".
    expect(chunkText("hello world!", 10)).toEqual(["hello", "world!"])
  })

  test("prefers a paragraph break over a space", () => {
    // The paragraph break wins for the first cut even though a later space
    // would also fit; the remainder then falls back to space-splitting.
    const text = "first para\n\nsecond one here"
    expect(chunkText(text, 14)).toEqual(["first para", "second one", "here"])
  })

  test("hard-cuts a run with no whitespace to break on", () => {
    const url = "x".repeat(25)
    expect(chunkText(url, 10)).toEqual(["x".repeat(10), "x".repeat(10), "x".repeat(5)])
  })

  test("no chunk opens with stray whitespace after a hard cut", () => {
    // A separator sitting exactly on the boundary is invisible to the window,
    // so the cut is hard and the remainder used to keep its leading space.
    const chunks = chunkText(`${"a".repeat(10)} ${"b".repeat(3)}`, 10)
    expect(chunks).toEqual(["a".repeat(10), "bbb"])
    for (const c of chunks) expect(c).toBe(c.trimStart())
  })

  test("preserves content across chunks (only separators are dropped)", () => {
    const text = "alpha beta gamma delta epsilon zeta"
    const joined = chunkText(text, 12).join(" ")
    expect(joined).toBe(text)
  })

  test("emits no empty chunks for whitespace-heavy input", () => {
    for (const c of chunkText(`a${" ".repeat(50)}b`, 10)) {
      expect(c.length).toBeGreaterThan(0)
    }
  })

  test("rejects a non-positive limit rather than looping forever", () => {
    expect(() => chunkText("abc", 0)).toThrow("limit must be positive")
  })

  test("returns no chunk for empty input (never an empty send)", () => {
    // The bug this guards: chunkText("") used to early-return [""], which the
    // outbound worker turned into sendMessage("") -> Telegram 400 -> every
    // retry burned. [] makes the worker no-op instead.
    expect(chunkText("", TELEGRAM_TEXT_LIMIT)).toEqual([])
  })

  test("a realistic over-limit Telegram reply splits and stays in bounds", () => {
    // The bug this guards: >4096 chars used to throw GrammyError 400, burn all
    // 5 retries, and deliver nothing.
    const reply = "Bu javob juda uzun. ".repeat(400) // ~8000 chars
    const chunks = chunkText(reply, TELEGRAM_TEXT_LIMIT)
    expect(chunks.length).toBeGreaterThan(1)
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(TELEGRAM_TEXT_LIMIT)
  })

  test("Meta limit is tighter than Telegram's", () => {
    expect(META_TEXT_LIMIT).toBeLessThan(TELEGRAM_TEXT_LIMIT)
  })
})
