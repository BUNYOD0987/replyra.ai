import { describe, expect, test } from "bun:test"
import { defaultAgentSystemPrompt, detectReplyLanguage } from "@replyra/ai"

/**
 * Мягкой инструкции «отвечай на языке клиента» Flash-Lite не хватает: промпт
 * сам на узбекском и перетягивает ответ (проверено на проде: чистый русский
 * вопрос → узбекский ответ даже с инструкцией). Язык определяем детерминиро-
 * ванно эвристикой и вшиваем директиву на языке ответа.
 */
describe("detectReplyLanguage", () => {
  test("кириллица без узбекских букв → ru", () => {
    expect(detectReplyLanguage("Сколько стоит доставка по Ташкенту?")).toBe("ru")
  })
  test("смешанное «Салом + русский» → ru (кириллицы больше)", () => {
    expect(detectReplyLanguage("Салом! Чем ты можешь помочь моему магазину?")).toBe("ru")
  })
  test("узбекская кириллица (ў/қ/ғ/ҳ) → uz", () => {
    expect(detectReplyLanguage("Қандай ёрдам бера оласиз? Нархлар қанча?")).toBe("uz")
  })
  test("узбекская латиница → uz", () => {
    expect(detectReplyLanguage("Ish vaqtingiz qanday? Yakshanba kuni ishlaysizmi?")).toBe("uz")
    expect(detectReplyLanguage("Sizda eng arzon ko‘ylak qancha turadi?")).toBe("uz")
  })
  test("английский → en", () => {
    expect(detectReplyLanguage("What are your working hours on Sunday?")).toBe("en")
  })
  test("пусто/цифры → null", () => {
    expect(detectReplyLanguage("12345 !!!")).toBeNull()
  })

  /**
   * Команды Telegram — не сообщение покупателя, у них нет языка. Раньше
   * «/start» считался английским (латиница есть, узбекские слова не совпали →
   * последний return "en"), в промпт уходило REPLY IN ENGLISH ONLY, и бот
   * встречал узбекскую и русскую аудиторию английским приветствием. А /start
   * отправляет боту вообще каждый новый человек.
   */
  test("голая команда → null, языка у неё нет", () => {
    expect(detectReplyLanguage("/start")).toBeNull()
    expect(detectReplyLanguage("/help")).toBeNull()
    expect(detectReplyLanguage("/settings@replyra_bot")).toBeNull()
  })

  test("команда с текстом → язык текста, а не команды", () => {
    expect(detectReplyLanguage("/start сколько стоит доставка")).toBe("ru")
    expect(detectReplyLanguage("/help narxlar qancha turadi")).toBe("uz")
  })

  test("слово со слешем внутри текста командой не считается", () => {
    expect(detectReplyLanguage("What are your working hours?")).toBe("en")
  })
})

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

  test("русское сообщение клиента → русская директива в промпте", () => {
    const p = defaultAgentSystemPrompt({
      name: "Тест",
      language: "uz",
      customerMessage: "Сколько стоит доставка по Ташкенту?",
    })
    expect(p).toContain("ПО-РУССКИ")
  })

  test("узбекское сообщение → узбекская директива", () => {
    const p = defaultAgentSystemPrompt({
      name: "Тест",
      language: "ru",
      customerMessage: "Ish vaqtingiz qanday?",
    })
    expect(p).toContain("O‘ZBEK TILIDA")
  })

  test("язык не определился → директивы нет, работает запасной", () => {
    const p = defaultAgentSystemPrompt({ name: "Тест", language: "ru", customerMessage: "123" })
    expect(p).not.toContain("ПО-РУССКИ")
    expect(p).toContain("rus tilida")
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
