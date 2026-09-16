import { describe, expect, test } from "bun:test"
import { buildSnippets, clipText, createAnswerCache } from "../src/modules/demo/answer"
import { DEMO_QUESTIONS } from "../src/modules/demo/prompt"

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

const DELIVERY =
  "Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная. Доставка в регионы Узбекистана: через BTS, 3–5 дней, от 35 000 сум."
const DELIVERY_Q = "Сколько стоит доставка по Ташкенту и как быстро привезёте?"

describe("buildSnippets", () => {
  test("берёт предложения чанка, ближе всего к вопросу", () => {
    const s = buildSnippets([{ sourceId: "p", content: PRICE }], names, DELIVERY_Q)
    expect(s).toEqual([{ source: "Narxlar — Barakat.pdf", text: DELIVERY }])
  })

  // Так чанк выглядит на самом деле: chunkText схлопывает переносы в пробелы.
  test("работает и на чанке в одну строку", () => {
    const flat = PRICE.replace(/\s+/g, " ")
    const s = buildSnippets([{ sourceId: "p", content: flat }], names, DELIVERY_Q)
    expect(s[0]?.text).toBe(DELIVERY)
  })

  test("один фрагмент на источник, чанки без совпадений не показываются", () => {
    const s = buildSnippets(
      [
        { sourceId: "f", content: FAQ },
        { sourceId: "f", content: PRICE },
        { sourceId: "x", content: PRICE },
        { sourceId: "p", content: PRICE },
      ],
      names,
      "Yakshanba kuni ishlaysizmi?",
    )
    expect(s).toEqual([
      { source: "FAQ — Barakat.md", text: "Yakshanba — dam olish kuni, ishlamaymiz." },
    ])
  })

  test("второй источник — только если совпадает с вопросом не хуже первого", () => {
    const address =
      "Адрес: Ташкент, Чиланзарский район, ул. Бунёдкор 12. Ориентир — метро Чиланзар."
    const weak = buildSnippets(
      [
        { sourceId: "p", content: PRICE },
        { sourceId: "f", content: address },
      ],
      names,
      DELIVERY_Q,
    )
    expect(weak.map((x) => x.source)).toEqual(["Narxlar — Barakat.pdf"])

    const s = buildSnippets([{ sourceId: "f", content: address }], names, "Какой у вас адрес?")
    expect(s[0]?.text).toBe("Адрес: Ташкент, Чиланзарский район, ул. Бунёдкор 12.")
  })
})

/**
 * Английские вопросы демо. База магазина русско-узбекская, фрагмент ищется по
 * корням слов — и английский вопрос не совпадал с ней ни одним: на /en ответ
 * приходил с `"snippets":[]`, без карточки «откуда взят ответ».
 */
describe("buildSnippets для английских вопросов", () => {
  // Как в scripts/seed-demo.ts, в одну строку — так чанк выглядит после chunkText.
  const RETURNS_FAQ =
    "Часто задаваемые вопросы — магазин «Barakat». Адрес: Ташкент, Чиланзарский район, ул. Бунёдкор 12. Ориентир — метро Чиланзар. Возврат и обмен: товар можно вернуть или обменять в течение 10 дней с чеком, если вещь не носили и ярлыки на месте. Деньги возвращаем тем же способом, каким платили."
  const flatPrice = PRICE.replace(/\s+/g, " ")

  test("английский текст вопроса с базой не совпадает — поэтому нужен snippetQuery", () => {
    const s = buildSnippets(
      [{ sourceId: "p", content: flatPrice }],
      names,
      DEMO_QUESTIONS.deliveryEn.text,
    )
    expect(s).toEqual([])
  })

  test("доставка: запрос на языке документа находит строку прайса", () => {
    const q = DEMO_QUESTIONS.deliveryEn
    const s = buildSnippets(
      [{ sourceId: "p", content: flatPrice }],
      names,
      q.snippetQuery ?? q.text,
    )
    expect(s).toEqual([{ source: "Narxlar — Barakat.pdf", text: DELIVERY }])
  })

  test("возврат: запрос на языке документа находит строку FAQ", () => {
    const q = DEMO_QUESTIONS.returnsEn
    const s = buildSnippets(
      [{ sourceId: "f", content: RETURNS_FAQ }],
      names,
      q.snippetQuery ?? q.text,
    )
    expect(s[0]?.source).toBe("FAQ — Barakat.md")
    expect(s[0]?.text).toStartWith("Возврат и обмен: товар можно вернуть или обменять")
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
