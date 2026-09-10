import { expect, test } from "bun:test"
import { chunkText } from "../src/chunk"

test("empty → []", () => {
  expect(chunkText("")).toEqual([])
  expect(chunkText("   ")).toEqual([])
})

test("short text → single chunk", () => {
  const r = chunkText("Bir jumla. Ikki jumla.")
  expect(r.length).toBe(1)
  expect(r[0]).toContain("Bir jumla")
})

test("long text splits into multiple chunks with overlap", () => {
  const sentence = "Bu juda uzun gap bo'lib, u ko'p belgidan iborat. "
  const text = sentence.repeat(120) // ~5800 chars
  const chunks = chunkText(text, { maxChars: 1000, overlapChars: 100 })
  expect(chunks.length).toBeGreaterThan(3)
  for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1200)
})

test("delimiter-free run is hard-split under maxChars", () => {
  // No sentence delimiters at all (e.g. tabular PDF extraction).
  const blob = "abcdefghij".repeat(500) // 5000 chars, zero periods
  const chunks = chunkText(blob, { maxChars: 500, overlapChars: 50 })
  expect(chunks.length).toBeGreaterThan(1)
  // Bounded by maxChars + overlap (overlap tail is prepended to each chunk).
  for (const c of chunks) expect(c.length).toBeLessThanOrEqual(550)
})

test("respects custom maxChars", () => {
  const chunks = chunkText("a. ".repeat(500), { maxChars: 200, overlapChars: 20 })
  expect(chunks.length).toBeGreaterThan(1)
})

test("overlapChars >= maxChars must not drop middle content", () => {
  // Regression: rest.slice(maxChars - overlapChars) with a NEGATIVE index
  // slices from the string END, silently losing the middle of the text.
  // 120 unique 10-char markers, zero sentence delimiters → hard-split path.
  const markers = Array.from({ length: 120 }, (_, i) => `X${String(i).padStart(8, "0")}|`)
  const text = markers.join("") // exactly 1200 chars, no whitespace
  const chunks = chunkText(text, { maxChars: 500, overlapChars: 600 })
  const joined = chunks.join(" ")
  for (const m of markers) {
    // Old behavior: chunks were [0:500] and [1100:1200] → markers 50..109
    // (chars 500..1100) vanished entirely.
    expect(joined).toContain(m)
  }
  // Overlap is clamped to maxChars - 1, so no chunk exceeds max + clamped overlap.
  for (const c of chunks) expect(c.length).toBeLessThanOrEqual(2 * 500)
})

test("chunk shorter than overlapChars is not duplicated wholesale into next chunk", () => {
  // current = "Qisqa gap. " (11 chars) < overlapChars (80): old code computed
  // current.slice(Math.max(0, 11 - 80)) = current.slice(0) → prepended the
  // ENTIRE previous chunk to the next one.
  const shortSentence = "Qisqa gap. " // 11 chars incl. trailing space
  const longSentence = `${"a".repeat(93)}. ` // 95 chars; 11 + 95 > maxChars
  const chunks = chunkText(shortSentence + longSentence, {
    maxChars: 100,
    overlapChars: 80,
  })
  expect(chunks.length).toBe(2)
  expect(chunks[0]).toBe("Qisqa gap.")
  // The second chunk must NOT contain the whole first chunk.
  expect(chunks[1]).not.toContain("Qisqa gap.")
  expect(chunks[1]).toBe(`${"a".repeat(93)}.`)
})

test("lines: строка таблицы без точек не режется посередине", () => {
  const rows = Array.from(
    { length: 60 },
    (_, i) =>
      `Товар: Платье №${i}; Цена, сум: ${250000 + i * 1000}; Размеры: S, M, L; Наличие: есть`,
  )
  const chunks = chunkText(rows.join("\n"), { maxChars: 500, overlapChars: 0, lines: true })
  expect(chunks.length).toBeGreaterThan(3)
  for (const c of chunks) {
    expect(c.startsWith("Товар: ")).toBe(true)
    expect(c.endsWith("Наличие: есть")).toBe(true)
  }
  // Без lines тот же текст режется механически — ради этого опция и есть.
  const flat = chunkText(rows.join("\n"), { maxChars: 500, overlapChars: 0 })
  expect(flat.some((c) => !c.endsWith("Наличие: есть"))).toBe(true)
})
