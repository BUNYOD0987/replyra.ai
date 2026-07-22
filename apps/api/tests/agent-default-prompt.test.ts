import { describe, expect, test } from "bun:test"
import { defaultAgentSystemPrompt } from "@replyra/ai"

/**
 * Агент без своего systemPrompt должен зеркалить язык клиента, а не отвечать
 * только по-узбекски: старые захардкоженные дефолты каналов («O'zbek tilida
 * javob bering») заставляли ru-агента отвечать по-узбекски на русские вопросы.
 */
describe("defaultAgentSystemPrompt", () => {
  test("велит отвечать на языке клиента", () => {
    const p = defaultAgentSystemPrompt({ name: "Тест", language: "ru" })
    expect(p).toContain("mijoz yozgan tilda")
    expect(p).not.toContain("O'zbek tilida javob bering")
  })

  test("язык агента — запасной при неясном языке", () => {
    expect(defaultAgentSystemPrompt({ name: "А", language: "ru" })).toContain("rus tilida")
    expect(defaultAgentSystemPrompt({ name: "А", language: "en" })).toContain("ingliz tilida")
    expect(defaultAgentSystemPrompt({ name: "А", language: "uz" })).toContain("o‘zbek tilida")
    // неизвестный/пустой язык — узбекский по умолчанию
    expect(defaultAgentSystemPrompt({ name: "А" })).toContain("o‘zbek tilida")
  })

  test("имя агента и правила канала попадают в промпт", () => {
    const p = defaultAgentSystemPrompt({
      name: "Barakat",
      language: "uz",
      extraRules: "Faqat bilimlar bazasidagi ma'lumotga tayaning.",
    })
    expect(p).toContain('"Barakat"')
    expect(p).toContain("Faqat bilimlar bazasidagi")
  })
})
