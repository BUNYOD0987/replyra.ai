import { expect, test } from "bun:test";
import { chunkText } from "../src/chunk";

test("empty → []", () => {
  expect(chunkText("")).toEqual([]);
  expect(chunkText("   ")).toEqual([]);
});

test("short text → single chunk", () => {
  const r = chunkText("Bir jumla. Ikki jumla.");
  expect(r.length).toBe(1);
  expect(r[0]).toContain("Bir jumla");
});

test("long text splits into multiple chunks with overlap", () => {
  const sentence = "Bu juda uzun gap bo'lib, u ko'p belgidan iborat. ";
  const text = sentence.repeat(120); // ~5800 chars
  const chunks = chunkText(text, { maxChars: 1000, overlapChars: 100 });
  expect(chunks.length).toBeGreaterThan(3);
  for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1200);
});

test("delimiter-free run is hard-split under maxChars", () => {
  // No sentence delimiters at all (e.g. tabular PDF extraction).
  const blob = "abcdefghij".repeat(500); // 5000 chars, zero periods
  const chunks = chunkText(blob, { maxChars: 500, overlapChars: 50 });
  expect(chunks.length).toBeGreaterThan(1);
  // Bounded by maxChars + overlap (overlap tail is prepended to each chunk).
  for (const c of chunks) expect(c.length).toBeLessThanOrEqual(550);
});

test("respects custom maxChars", () => {
  const chunks = chunkText("a. ".repeat(500), { maxChars: 200, overlapChars: 20 });
  expect(chunks.length).toBeGreaterThan(1);
});
