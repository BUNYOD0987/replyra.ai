import { describe, expect, test } from "bun:test"
import { DEMO_QUESTIONS, buildDemoSystemPrompt } from "../src/modules/demo/prompt"

/**
 * Язык ответа демо прибит к вопросу детерминированно, а не «на языке вопроса»:
 * база знаний демо-магазина узбекская, и модель следовала за языком контекста —
 * на русский вопрос про доставку отвечала по-узбекски (баг с прода, 2026-07-22).
 */
describe("landing demo prompt", () => {
  test("у каждого вопроса задан язык ответа", () => {
    for (const q of Object.values(DEMO_QUESTIONS)) {
      expect(["ru", "uz"]).toContain(q.lang)
    }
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
