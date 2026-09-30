import { describe, expect, test } from "bun:test"
import {
  DEMO_QUESTIONS,
  buildDemoSystemPrompt,
  demoQuestion,
  demoQuestionsFor,
} from "../src/modules/demo/prompt"

/**
 * Язык ответа демо прибит к вопросу детерминированно, а не «на языке вопроса»:
 * база знаний демо-магазина узбекская, и модель следовала за языком контекста —
 * на русский вопрос про доставку отвечала по-узбекски (баг с прода, 2026-07-22).
 */
describe("landing demo prompt", () => {
  test("у каждого вопроса задан язык ответа", () => {
    for (const q of Object.values(DEMO_QUESTIONS)) {
      expect(["ru", "uz", "en"]).toContain(q.lang)
    }
  })

  test("у каждого английского вопроса есть запрос фрагмента на языке базы", () => {
    // База демо русско-узбекская, фрагмент «откуда ответ» ищется по корням
    // слов: без такого запроса на /en ответ приходил без карточки источника.
    const docTexts = Object.values(DEMO_QUESTIONS)
      .filter((q) => q.lang !== "en")
      .map((q) => q.text)
    const en = Object.values(DEMO_QUESTIONS).filter((q) => q.lang === "en")
    expect(en.length).toBeGreaterThan(0)
    for (const q of en) {
      expect(q.snippetQuery).toBeDefined()
      expect(docTexts).toContain(q.snippetQuery as string)
    }
  })

  test("английский вопрос → явная директива отвечать по-английски", () => {
    // Локаль /en заявляет английский одним из трёх языков продукта, но все
    // вопросы демо были узбекскими и русскими: англоязычный посетитель не
    // видел ни одного ответа на своём языке.
    const system = buildDemoSystemPrompt(DEMO_QUESTIONS.deliveryEn.lang, "КОНТЕКСТ-ЗАГЛУШКА")
    expect(system).toContain("ONLY in English")
  })

  test("русский вопрос → явная директива отвечать по-русски", () => {
    const system = buildDemoSystemPrompt(DEMO_QUESTIONS.delivery.lang, "КОНТЕКСТ-ЗАГЛУШКА")
    expect(system).toContain("ТОЛЬКО по-русски")
    expect(system).not.toContain("на языке вопроса")
  })

  test("узбекский вопрос → явная директива отвечать по-узбекски латиницей", () => {
    const system = buildDemoSystemPrompt(DEMO_QUESTIONS.hours.lang, "КОНТЕКСТ-ЗАГЛУШКА")
    expect(system).toContain("FAQAT o‘zbek tilida")
    expect(system).toContain("lotin")
  })

  test("контекст попадает в промпт", () => {
    const system = buildDemoSystemPrompt("ru", "цена доставки 25 000 сум")
    expect(system).toContain("цена доставки 25 000 сум")
  })
})

/**
 * Порядок вопросов зависит от языка страницы.
 *
 * Смесь языков — это и есть демонстрация мультиязычности, поэтому вопросы не
 * фильтруются. Но начинать надо с языка, на котором человек читает страницу:
 * иначе на /en первыми шли узбекские, и посетитель уходил, решив, что
 * английского здесь нет.
 */
describe("demoQuestionsFor", () => {
  test("первыми идут вопросы на языке страницы", () => {
    expect(demoQuestionsFor("en")[0].id).toBe("deliveryEn")
    expect(demoQuestionsFor("ru")[0].id).toBe("delivery")
    expect(demoQuestionsFor("uz")[0].id).toBe("hours")
  })

  test("ни один вопрос не теряется", () => {
    for (const loc of ["uz", "ru", "en", "чепуха"]) {
      expect(demoQuestionsFor(loc).length).toBe(Object.keys(DEMO_QUESTIONS).length)
    }
  })

  test("неизвестная локаль не роняет список", () => {
    // На лендинг можно прийти по адресу с чем угодно в префиксе — список
    // вопросов не должен от этого пустеть.
    expect(demoQuestionsFor("kk")[0].id).toBe("hours")
  })
})

/**
 * Белый список демо — только собственные ключи. Прямой доступ к объекту
 * находил унаследованные свойства: q="constructor" проходил проверку, и
 * /demo/ask падал 500, успев списать попытку из суточного бюджета.
 */
describe("demoQuestion", () => {
  test("ключи Object.prototype — не вопросы", () => {
    for (const id of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
      expect(demoQuestion(id)).toBeNull()
    }
  })

  test("незнакомый id — null", () => {
    expect(demoQuestion("nope")).toBeNull()
    expect(demoQuestion("")).toBeNull()
  })

  test("каждый вопрос белого списка находится", () => {
    for (const [id, q] of Object.entries(DEMO_QUESTIONS)) {
      expect(demoQuestion(id)).toBe(q)
    }
  })
})
