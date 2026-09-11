import { describe, expect, test } from "bun:test"
import { buildSnippets, clipText, createAnswerCache } from "../src/modules/demo/answer"

const PRICE = `NARXLAR (2026-yil iyul):
- Yozgi ko'ylak (paxta) — 180 000 so'mdan boshlab.

Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная.
Доставка в регионы Узбекистана: через BTS, 3–5 дней, от 35 000 сум.`
const FAQ =
  "Ish vaqti: dushanba–shanba 9:00 dan 18:00 gacha. Yakshanba — dam olish kuni, ishlamaymiz."
const names = new Map([
  ["p", "Narxlar — Barakat.pdf"],
  ["f", "FAQ — Barakat.md"],
])

describe("buildSnippets", () => {
  test("берёт строку чанка, ближе всего к вопросу", () => {
    const s = buildSnippets(
      [{ sourceId: "p", content: PRICE }],
      names,
      "Сколько стоит доставка по Ташкенту и как быстро привезёте?",
    )
    expect(s).toEqual([
      {
        source: "Narxlar — Barakat.pdf",
        text: "Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная.",
      },
    ])
  })

  test("один фрагмент на источник, неизвестные пропускаются, не больше limit", () => {
    const s = buildSnippets(
      [
        { sourceId: "f", content: FAQ },
        { sourceId: "f", content: PRICE },
        { sourceId: "x", content: PRICE },
        { sourceId: "p", content: PRICE },
      ],
      names,
      "Yakshanba kuni ishlaysizmi?",
      2,
    )
    expect(s.map((x) => x.source)).toEqual(["FAQ — Barakat.md", "Narxlar — Barakat.pdf"])
    expect(s[0]?.text).toBe(FAQ)
  })
})

describe("clipText", () => {
  test("режет по слову и ставит многоточие", () => {
    expect(clipText("один два три четыре пять", 13)).toBe("один два три…")
  })

  test("короткий текст не трогает, пробелы схлопывает", () => {
    expect(clipText("  а\n\nб  ")).toBe("а б")
  })
})

describe("createAnswerCache", () => {
  test("отдаёт в пределах TTL и забывает после", () => {
    let now = 1000
    const cache = createAnswerCache(500, () => now)
    const answer = { text: "ok", sources: [], snippets: [] }
    cache.set("q", answer)
    now = 1499
    expect(cache.get("q")).toEqual(answer)
    now = 1500
    expect(cache.get("q")).toBeNull()
  })
})
