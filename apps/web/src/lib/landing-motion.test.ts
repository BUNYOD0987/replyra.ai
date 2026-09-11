import { describe, expect, test } from "bun:test"
import {
  WORD_FADE_MS,
  WORD_STEP_MS,
  heroTimeline,
  motionVars,
  splitLead,
  streamWords,
} from "./landing-motion"

describe("splitLead", () => {
  test("делит по первому концу предложения", () => {
    expect(splitLead("Ваш магазин закрыт. Ваш агент — нет.")).toEqual([
      "Ваш магазин закрыт.",
      "Ваш агент — нет.",
    ])
    expect(splitLead("Doʻkoningiz yopiq. Agentingiz — yoʻq.")).toEqual([
      "Doʻkoningiz yopiq.",
      "Agentingiz — yoʻq.",
    ])
  })

  test("одно предложение — всё в ударную часть", () => {
    expect(splitLead("Один агент")).toEqual(["", "Один агент"])
  })
})

test("streamWords: шаг и пробел за словом", () => {
  expect(streamWords("25 000 сум", 100, 10)).toEqual([
    { text: "25 ", at: 100 },
    { text: "000 ", at: 110 },
    { text: "сум", at: 120 },
  ])
})

test("heroTimeline: реплики идут друг за другом", () => {
  const pace = { start: 100, afterCustomer: 500, think: 800, afterAgent: 600 }
  const [q, a, q2] = heroTimeline(
    [
      { from: "customer", text: "Salom!" },
      { from: "agent", text: "Ha, ishlaymiz" },
      { from: "customer", text: "Спасибо" },
    ],
    pace,
  )
  expect(q).toEqual({ at: 100, thinkUntil: 100, words: [], doneAt: 100 })
  expect(a?.at).toBe(600)
  expect(a?.thinkUntil).toBe(1400)
  expect(a?.words.map((w) => w.at)).toEqual([1400, 1400 + WORD_STEP_MS])
  expect(a?.doneAt).toBe(1400 + WORD_STEP_MS + WORD_FADE_MS)
  expect(q2?.at).toBe((a?.doneAt ?? 0) + 600)
})

test("motionVars", () => {
  expect(motionVars({ at: 250, until: 900 }) as Record<string, string>).toEqual({
    "--at": "250ms",
    "--until": "900ms",
  })
})
