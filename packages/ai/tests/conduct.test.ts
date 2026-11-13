import { describe, expect, test } from "bun:test"
import { agentInstructions } from "../src/agents"
import {
  CONDUCT_RULE,
  NO_REPLY,
  PERSONAL_ACCOUNT_RULE,
  hasProfanity,
  isNoReply,
} from "../src/conduct"

/**
 * Правила поведения добавляются к ЛЮБОМУ промпту — своему, шаблонному,
 * дефолтному. Владелец пишет «кто ты и что продаёшь», а не «не матерись и не
 * обещай скидок»: без общего блока запреты держались бы только у тех, кто
 * догадался их написать.
 */
describe("agentInstructions", () => {
  test("правила поведения есть при собственном промпте владельца", () => {
    const text = agentInstructions({ systemPrompt: "Ты продавец обуви." }, { canHandOff: false })
    expect(text).toContain("Ты продавец обуви.")
    expect(text).toContain(CONDUCT_RULE)
  })

  test("правила поведения не вытесняют базу знаний и передачу человеку", () => {
    const text = agentInstructions(
      { systemPrompt: "Ты продавец.", knowledgeContext: "KNOWLEDGE: цена 85 000" },
      { canHandOff: true },
    )
    expect(text).toContain(CONDUCT_RULE)
    expect(text).toContain("KNOWLEDGE: цена 85 000")
    expect(text).toContain("requestHuman")
  })

  test("без инструмента передачи правило передачи не добавляется", () => {
    const text = agentInstructions({ systemPrompt: "Ты продавец." }, { canHandOff: false })
    expect(text).not.toContain("requestHuman")
  })
})

describe("CONDUCT_RULE", () => {
  test("на вопрос «ты бот?» велит назваться помощником, а не человеком и не ботом", () => {
    // Решение владельца: слово «бот» в ответе не звучит. Но и человеком агент
    // себя не называет — это закончилось бы жалобами.
    expect(CONDUCT_RULE).toContain("помощник")
    expect(CONDUCT_RULE).toContain("yordamchi")
    expect(CONDUCT_RULE).toMatch(/never claim to be a human/i)
    expect(CONDUCT_RULE).toMatch(/do not use the word "bot"/i)
  })
})

describe("hasProfanity", () => {
  test("ловит русский мат в разных формах", () => {
    for (const s of [
      "иди на хуй",
      "Да нахуй это надо",
      "это пиздец какой-то",
      "блядь",
      "Блять, опять",
      "заебал уже",
      "ёб твою мать",
      "ты долбоёб",
      "сука",
      "ну ты и мудак",
      "пидор",
      "охуеть можно",
      "спиздили",
    ]) {
      expect([s, hasProfanity(s)]).toEqual([s, true])
    }
  })

  test("ловит узбекскую брань латиницей и кириллицей", () => {
    for (const s of [
      "jalab",
      "sen jalabsan",
      "qo'toq",
      "qotoq",
      "onangni sikay",
      "sikaman",
      "dalbayob",
      "жалаб",
      "онангни сикай",
    ]) {
      expect([s, hasProfanity(s)]).toEqual([s, true])
    }
  })

  test("ловит мат транслитом", () => {
    for (const s of ["blyat", "suka", "pizdec", "nahuy", "idi naxuy", "xuy"]) {
      expect([s, hasProfanity(s)]).toEqual([s, true])
    }
  })

  test("не срабатывает на обычные слова, похожие по буквам", () => {
    // Ложное срабатывание стоит дорого: ответ не уходит, а диалог падает на
    // владельца. Каждое слово здесь — реальный риск подстрочного совпадения.
    for (const s of [
      "Подстрахуйте заказ предоплатой",
      "застрахуй посылку",
      "Учёба начинается в сентябре",
      "две буханки хлеба",
      "для себя и для тебя",
      "ребёнок до 7 лет бесплатно",
      "холестериновые бляшки",
      "хуже не будет",
      "художник и хулиган",
      "мудрый выбор",
      "сукно и сукины дети",
      "педикюр 120 000 сум",
      "потребление небольшое",
      "оскорблять нельзя",
      "siklon va sikl",
      "kotlet 25 000 so'm",
      "xuddi shunday, xush kelibsiz",
      "huquqiy maslahat",
      "Assalomu alaykum! Narxi 85 000 so'm.",
      "Здравствуйте! Чем могу помочь?",
      "",
    ]) {
      expect([s, hasProfanity(s)]).toEqual([s, false])
    }
  })
})

describe("isNoReply", () => {
  test("узнаёт метку молчания с любой обвязкой", () => {
    expect(isNoReply(NO_REPLY)).toBe(true)
    expect(isNoReply("  no_reply.  ")).toBe(true)
    expect(isNoReply("«NO_REPLY»\n")).toBe(true)
  })

  test("метка внутри текста — тоже молчание: служебное слово клиенту не уходит", () => {
    expect(isNoReply("NO_REPLY — это личное сообщение")).toBe(true)
  })

  test("обычный ответ — не молчание", () => {
    expect(isNoReply("Здравствуйте! Чем могу помочь?")).toBe(false)
    expect(isNoReply("")).toBe(false)
  })

  test("правило личного аккаунта называет ту же метку", () => {
    expect(PERSONAL_ACCOUNT_RULE).toContain(NO_REPLY)
  })
})
