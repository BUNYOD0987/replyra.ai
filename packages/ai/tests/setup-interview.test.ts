import { describe, expect, test } from "bun:test"
import { DEFAULT_MODEL, FALLBACK_MODEL } from "../src/models"
import {
  SETUP_MAX_ANSWERS,
  type SetupGenerate,
  type SetupTurn,
  buildSetupDraftPrompt,
  buildSetupSystemPrompt,
  normalizeSetupDraft,
  normalizeSetupStep,
  renderTranscript,
  runSetupInterview,
} from "../src/setup-interview"

/**
 * «Настроить в чате с ИИ»: вопросы задаёт модель, но в агента попадает только
 * то, что прошло схему и нормализацию. Сеть в этих тестах не нужна — вызов
 * модели подменяется.
 */

const rawDraft = (over: Record<string, unknown> = {}) => ({
  name: "Bolajon",
  businessType: "shop",
  about: ["Ташкент"],
  rules: [],
  ...over,
})
const question = (q: string | null, suggestions: string[] = []) => ({
  done: false,
  question: q,
  suggestions,
  draft: null,
})
const finished = (over: Record<string, unknown> = {}) => ({
  done: true,
  question: null,
  suggestions: [],
  draft: rawDraft(over),
})
const talk = (answers: number): SetupTurn[] =>
  Array.from({ length: answers }).flatMap((_, i) => [
    { role: "assistant" as const, text: `Вопрос ${i + 1}?` },
    { role: "user" as const, text: `Ответ ${i + 1}` },
  ])

describe("шаг интервью", () => {
  test("вопрос: пробелы обрезаны, подсказок не больше трёх и без повторов", () => {
    const step = normalizeSetupStep(
      question("  Есть ли доставка?  ", [
        "Нет доставки",
        "нет доставки",
        " ",
        "Да",
        "Самовывоз",
        "Ещё",
      ]),
    )
    expect(step).toEqual({
      done: false,
      question: "Есть ли доставка?",
      suggestions: ["Нет доставки", "Да", "Самовывоз"],
    })
  })

  test("подсказка с цифрой выбрасывается: это выдуманные часы или цена", () => {
    // Живой прогон: на вопрос «когда вы работаете» модель предложила кнопку
    // «Ежедневно с 10 до 20». Нажал — и неправда стала фактом о магазине.
    const step = normalizeSetupStep(
      question("Когда вы работаете?", ["Только онлайн", "Ежедневно с 10 до 20", "Круглосуточно"]),
    )
    expect(step).toMatchObject({ suggestions: ["Только онлайн", "Круглосуточно"] })
  })

  test("пустой вопрос — ответ непригоден: показывать владельцу нечего", () => {
    expect(normalizeSetupStep(question("   "))).toBeNull()
    expect(normalizeSetupStep(question(null))).toBeNull()
  })

  test("модель закончила сама: черновик из того же ответа, без черновика — непригодно", () => {
    expect(normalizeSetupStep(finished())).toEqual({
      done: true,
      draft: { name: "Bolajon", businessType: "shop", about: ["Ташкент"], rules: [] },
    })
    expect(
      normalizeSetupStep({ done: true, question: null, suggestions: [], draft: null }),
    ).toBeNull()
    expect(normalizeSetupStep("не объект")).toBeNull()
  })
})

describe("черновик агента", () => {
  test("кавычки вокруг названия сняты, маркеры списков убраны, пустое и повторы выкинуты", () => {
    const step = normalizeSetupDraft(
      rawDraft({
        name: " «Bolajon» ",
        about: [
          "- Ташкент, Чиланзар",
          "• Каждый день с 10 до 21",
          "",
          "ташкент, чиланзар",
          "1. Доставка 25 000 сум",
        ],
        rules: ["— Не обещай скидки"],
      }),
    )
    expect(step).toEqual({
      done: true,
      draft: {
        name: "Bolajon",
        businessType: "shop",
        about: ["Ташкент, Чиланзар", "Каждый день с 10 до 21", "Доставка 25 000 сум"],
        rules: ["Не обещай скидки"],
      },
    })
  })

  test("незнакомый тип бизнеса или не объект — непригодно", () => {
    expect(normalizeSetupDraft(rawDraft({ businessType: "casino" }))).toBeNull()
    expect(normalizeSetupDraft(null)).toBeNull()
    // Ответ в форме шага интервью — не черновик.
    expect(normalizeSetupDraft(question("Ещё вопрос?"))).toBeNull()
  })

  test("название длиннее 100 символов обрезается — столько принимает POST /agents", () => {
    const step = normalizeSetupDraft(rawDraft({ name: "А".repeat(300) }))
    expect(step?.done && step.draft.name.length).toBe(100)
  })
})

describe("инструкции модели", () => {
  test("интервью: язык вопросов — язык кабинета, прайс не спрашиваем, счёт вопросов верный", () => {
    const uz = buildSetupSystemPrompt({ locale: "uz", answers: 2 })
    expect(uz).toContain("Write in Uzbek (Latin script)")
    expect(uz).toContain("Do NOT ask for prices")
    expect(uz).toContain(
      `at most ${SETUP_MAX_ANSWERS} questions in total; ${SETUP_MAX_ANSWERS - 2} left`,
    )
  })

  test("сборка черновика: ни слова о том, как задавать вопросы", () => {
    // Приписку «закончи сейчас» к инструкции интервью обе модели игнорировали
    // и задавали следующий вопрос. У сборки своя инструкция — без вопросов.
    const p = buildSetupDraftPrompt()
    expect(p).toContain("The interview is finished")
    expect(p).not.toContain("Ask ONE short question")
    expect(p).not.toContain("suggestions")
    expect(p).toContain("- about:")
  })

  test("переписка уходит модели одним сообщением с подписанными репликами", () => {
    expect(renderTranscript(talk(1))).toBe(
      "INTERVIEW SO FAR:\nASSISTANT: Вопрос 1?\nOWNER: Ответ 1\n\nReturn the next step.",
    )
    expect(renderTranscript(talk(1), "draft")).toEndWith("Return the draft.")
  })
})

describe("runSetupInterview", () => {
  test("возвращает вопрос основной модели", async () => {
    const calls: string[] = []
    const generate: SetupGenerate = async ({ model, mode }) => {
      calls.push(`${mode}:${model}`)
      return question("Где вы находитесь?")
    }
    const step = await runSetupInterview({ locale: "ru", turns: talk(1) }, generate)
    expect(step).toEqual({ done: false, question: "Где вы находитесь?", suggestions: [] })
    expect(calls).toEqual([`ask:${DEFAULT_MODEL}`])
  })

  test("сбой основной модели — одна попытка на запасной", async () => {
    const calls: string[] = []
    const generate: SetupGenerate = async ({ model }) => {
      calls.push(model)
      if (model === DEFAULT_MODEL) throw new Error("gateway 503")
      return finished()
    }
    const step = await runSetupInterview({ locale: "ru", turns: talk(3) }, generate)
    expect(step.done).toBe(true)
    expect(calls).toEqual([DEFAULT_MODEL, FALLBACK_MODEL])
  })

  test("непригодный ответ основной модели тоже уводит на запасную", async () => {
    const generate: SetupGenerate = async ({ model }) =>
      model === DEFAULT_MODEL ? question("") : question("Как платят?")
    const step = await runSetupInterview({ locale: "en", turns: talk(2) }, generate)
    expect(step).toEqual({ done: false, question: "Как платят?", suggestions: [] })
  })

  test("после шестого ответа и по «хватит вопросов» модель собирает черновик, а не спрашивает", async () => {
    const modes: string[] = []
    const systems: string[] = []
    const generate: SetupGenerate = async ({ mode, system }) => {
      modes.push(mode)
      systems.push(system)
      return mode === "draft" ? rawDraft() : question("Ещё вопрос?")
    }
    const last = await runSetupInterview({ locale: "ru", turns: talk(SETUP_MAX_ANSWERS) }, generate)
    const early = await runSetupInterview({ locale: "ru", turns: talk(2), finish: true }, generate)
    const middle = await runSetupInterview({ locale: "ru", turns: talk(2) }, generate)
    expect(modes).toEqual(["draft", "draft", "ask"])
    expect(last.done).toBe(true)
    expect(early.done).toBe(true)
    expect(middle.done).toBe(false)
    expect(systems[0]).toBe(buildSetupDraftPrompt())
  })

  test("на сборке черновика вопрос вместо черновика — ошибка, а не лишний вопрос", async () => {
    const generate: SetupGenerate = async () => question("И ещё вопрос?")
    await expect(
      runSetupInterview({ locale: "ru", turns: talk(SETUP_MAX_ANSWERS) }, generate),
    ).rejects.toThrow("setup_interview_failed")
  })

  test("обе модели упали — ошибка", async () => {
    const generate: SetupGenerate = async () => {
      throw new Error("timeout")
    }
    await expect(runSetupInterview({ locale: "ru", turns: talk(1) }, generate)).rejects.toThrow(
      "setup_interview_failed",
    )
  })
})
