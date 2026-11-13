import { describe, expect, test } from "bun:test"
import { handedOffIn } from "../src/agents"
import { NO_KNOWLEDGE_DIRECTIVE } from "../src/knowledge-context"
import { admitsNoAnswer, isAcknowledgement, recordGapIfUnanswered } from "../src/knowledge-gaps"
import { buildTools } from "../src/tools"
import { HANDOFF_RULE, handoffInstruction } from "../src/tools/request-human"

/**
 * Пробел базы знаний — это ответ «уточню у коллеги», а не «поиск ничего не
 * нашёл». Фразы ниже — живые ответы gemini-3.1-flash-lite из проверки.
 */
describe("admitsNoAnswer", () => {
  test("узнаёт закреплённую фразу на трёх языках", () => {
    expect(admitsNoAnswer("Мне нужно уточнить это у коллеги.")).toBe(true)
    expect(admitsNoAnswer("Buni hamkasbimdan aniqlashim kerak.")).toBe(true)
    expect(admitsNoAnswer("I need to check this with a colleague.")).toBe(true)
  })

  test("терпит слова между глаголом и «у коллеги»", () => {
    expect(
      admitsNoAnswer("Мне нужно уточнить у коллеги детали по наличию размеров и доставке."),
    ).toBe(true)
    expect(admitsNoAnswer("Я уточню этот вопрос у коллеги и вернусь.")).toBe(true)
    expect(
      admitsNoAnswer(
        "У нас большой выбор, но мне нужно уточнить актуальное наличие и цены у коллеги.",
      ),
    ).toBe(true)
    expect(admitsNoAnswer("Buni hamkasblarimdan soʻrab aniqlayman.")).toBe(true)
    expect(admitsNoAnswer("Let me check that with my colleague.")).toBe(true)
  })

  test("обычный ответ пробелом не считается", () => {
    expect(admitsNoAnswer("Здравствуйте! Чем могу помочь?")).toBe(false)
    expect(admitsNoAnswer("Футболка стоит 85 000 сум, доставка по Ташкенту 1–2 дня.")).toBe(false)
    expect(admitsNoAnswer("Уточните, пожалуйста, размер.")).toBe(false)
    // «у коллег» в другом предложении — не то же самое.
    expect(admitsNoAnswer("Уточните размер. Спросите у коллег, если нужно.")).toBe(false)
    expect(admitsNoAnswer("Rahmat! Yana savollaringiz boʻlsa, yozing.")).toBe(false)
  })

  test("директива без фактов велит именно ту фразу, которую мы ищем", () => {
    // Если кто-то перепишет фразу в директиве, пробелы молча перестанут
    // записываться — этот тест упадёт раньше.
    const pinned = NO_KNOWLEDGE_DIRECTIVE.match(/"([^"]+)" \(ru\)/)?.[1] ?? ""
    const pinnedUz = NO_KNOWLEDGE_DIRECTIVE.match(/"([^"]+)" \(uz\)/)?.[1] ?? ""
    const pinnedEn = NO_KNOWLEDGE_DIRECTIVE.match(/"([^"]+)" \(en\)/)?.[1] ?? ""
    expect(admitsNoAnswer(pinned)).toBe(true)
    expect(admitsNoAnswer(pinnedUz)).toBe(true)
    expect(admitsNoAnswer(pinnedEn)).toBe(true)
  })

  test("директива больше не обещает «соединить с человеком» без инструмента", () => {
    expect(NO_KNOWLEDGE_DIRECTIVE).not.toContain("connect a human")
  })
})

describe("requestHuman", () => {
  test("инструмент есть только у агента, который знает свой диалог", () => {
    expect(Object.keys(buildTools({ workspaceId: "ws", ragEnabled: false }))).toEqual([])
    // Рядом теперь живёт createOrder — полный набор проверяет create-order.test.ts.
    expect(
      Object.keys(buildTools({ workspaceId: "ws", ragEnabled: false, conversationId: "c1" })),
    ).toContain("requestHuman")
  })

  test("на сайте просит контакт: ответить в чат виджета менеджер не может", () => {
    expect(handoffInstruction("widget")).toContain("phone number")
    expect(handoffInstruction("widget")).not.toContain("reply in this chat")
    expect(handoffInstruction("telegram")).toContain("reply in this chat")
  })

  test("правило запрещает обещать передачу без вызова инструмента", () => {
    expect(HANDOFF_RULE).toContain("Never say that you are passing anything to a person")
  })

  test("handedOffIn видит успешный вызов requestHuman в любом шаге", () => {
    const tool = (toolName: string, output: unknown) => ({ toolName, output })
    expect(handedOffIn([])).toBe(false)
    expect(handedOffIn([{ toolResults: [tool("searchKnowledge", { results: [] })] }])).toBe(false)
    expect(
      handedOffIn([
        { toolResults: [tool("requestHuman", { handedOver: true, tellCustomer: "…" })] },
        { toolResults: [] },
      ]),
    ).toBe(true)
  })
})

describe("ложные пробелы", () => {
  test("подтверждение после «уточню у коллеги» — не вопрос", () => {
    for (const ack of [
      "Хорошо",
      "ок, жду",
      "Спасибо!",
      "ha mayli",
      "xo'p, rahmat",
      "yo'q",
      "ok thanks",
    ]) {
      expect(isAcknowledgement(ack)).toBe(true)
    }
  })

  test("вопрос с подтверждением в начале остаётся вопросом", () => {
    for (const q of [
      "Да, а доставка в Самарканд есть?",
      "narxi qancha?",
      "ok, do you ship abroad?",
    ]) {
      expect(isAcknowledgement(q)).toBe(false)
    }
  })

  test("на подтверждение пробел не пишется даже при фразе «уточню у коллеги»", async () => {
    // До записи в базу не доходит: false возвращается раньше.
    expect(
      await recordGapIfUnanswered("w1", "хорошо, жду", "Мне нужно уточнить это у коллеги."),
    ).toBe(false)
  })
})
