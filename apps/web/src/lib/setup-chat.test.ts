import { describe, expect, test } from "bun:test"
import {
  SETUP_MAX_ANSWERS as SERVER_MAX_ANSWERS,
  SETUP_MAX_ANSWER_CHARS as SERVER_MAX_ANSWER_CHARS,
  SETUP_BUSINESS_TYPES,
} from "../../../../packages/ai/src/setup-interview"
import { PROMPT_TEMPLATES } from "./prompt-template"
import {
  SETUP_MAX_ANSWERS,
  SETUP_MAX_ANSWER_CHARS,
  type SetupTurn,
  parseSetupChatState,
} from "./setup-chat"

/**
 * Кабинет не импортирует @replyra/ai в браузер, поэтому числа интервью и
 * список типов бизнеса продублированы. Разойдутся — владелец упрётся в отказ
 * сервера или получит агента без заготовки; сверяем здесь.
 */
describe("кабинет и сервер согласны об интервью", () => {
  test("длина интервью и потолок ответа совпадают", () => {
    expect(SETUP_MAX_ANSWERS).toBe(SERVER_MAX_ANSWERS)
    expect(SETUP_MAX_ANSWER_CHARS).toBe(SERVER_MAX_ANSWER_CHARS)
  })

  test("типы бизнеса интервью — это заготовки формы и «other»", () => {
    expect([...SETUP_BUSINESS_TYPES]).toEqual([...PROMPT_TEMPLATES, "other"])
  })
})

describe("parseSetupChatState", () => {
  const turns: SetupTurn[] = [
    { role: "assistant", text: "Как называется ваш бизнес?" },
    { role: "user", text: "Bolajon" },
  ]

  test("сохранённая переписка восстанавливается вместе с черновиком", () => {
    const review = { name: "Bolajon", businessType: "shop", about: "Ташкент", rules: "" }
    expect(parseSetupChatState(JSON.stringify({ turns, review }))).toEqual({
      turns,
      review,
      suggestions: [],
    })
    expect(parseSetupChatState(JSON.stringify({ turns }))).toEqual({
      turns,
      review: null,
      suggestions: [],
    })
  })

  test("пустое, битое и чужое — как будто ничего не сохранено", () => {
    expect(parseSetupChatState(null)).toBeNull()
    expect(parseSetupChatState("{не json")).toBeNull()
    expect(parseSetupChatState(JSON.stringify({ turns: [turns[0]] }))).toBeNull()
    expect(parseSetupChatState(JSON.stringify({ turns: [turns[1], turns[0]] }))).toBeNull()
    expect(
      parseSetupChatState(JSON.stringify({ turns: [turns[0], { role: "system", text: "x" }] })),
    ).toBeNull()
  })

  test("черновик с чужими полями отбрасывается, переписка остаётся", () => {
    const saved = parseSetupChatState(JSON.stringify({ turns, review: { name: 5 } }))
    expect(saved).toEqual({ turns, review: null, suggestions: [] })
  })

  test("подсказки возвращаются только к вопросу, на который ещё не ответили", () => {
    const asked: SetupTurn[] = [...turns, { role: "assistant", text: "Есть ли доставка?" }]
    const chips = ["Нет доставки", "", 7, "Самовывоз", "Курьер", "Почта"]
    // Вопрос ждёт ответа — подсказки на месте: без мусора и не больше трёх.
    expect(
      parseSetupChatState(JSON.stringify({ turns: asked, suggestions: chips }))?.suggestions,
    ).toEqual(["Нет доставки", "Самовывоз", "Курьер"])
    // Последним идёт ответ владельца (запрос оборвался) — предлагать нечего.
    expect(parseSetupChatState(JSON.stringify({ turns, suggestions: chips }))?.suggestions).toEqual(
      [],
    )
  })
})
