import { describe, expect, test } from "bun:test"
import { isStartCommand, startGreeting } from "../src/services/greeting"

/**
 * /start — первое, что отправляет боту КАЖДЫЙ новый человек, и это не вопрос
 * покупателя, а служебная команда. Раньше она уезжала в модель как обычное
 * сообщение: ответ стоил токенов, шёл пару секунд и приходил по-английски
 * (латиница «/start» уводила определение языка в en). Отвечаем сами, мгновенно
 * и на языке человека.
 */

describe("распознавание команды", () => {
  test("голый /start — команда", () => {
    expect(isStartCommand("/start")).toBe(true)
    expect(isStartCommand("  /start  ")).toBe(true)
    expect(isStartCommand("/start@replyra_bot")).toBe(true)
  })

  test("/start с вопросом — уже не команда, это сообщение клиента", () => {
    // Telegram добавляет параметр к /start по deep-link, но если человек
    // дописал вопрос словами — на него надо ответить по существу.
    expect(isStartCommand("/start сколько стоит доставка")).toBe(false)
  })

  test("обычное сообщение — не команда", () => {
    expect(isStartCommand("привет")).toBe(false)
    expect(isStartCommand("/help")).toBe(false)
  })
})

describe("язык приветствия", () => {
  test("берётся из профиля Telegram", () => {
    expect(startGreeting("Replyra", "ru", "uz")).toContain("Здравствуйте")
    expect(startGreeting("Replyra", "en", "uz")).toContain("Hello")
    expect(startGreeting("Replyra", "uz", "ru")).toContain("Assalomu")
  })

  test("региональный код тоже понимается", () => {
    expect(startGreeting("Replyra", "ru-RU", "uz")).toContain("Здравствуйте")
    expect(startGreeting("Replyra", "en-US", "uz")).toContain("Hello")
  })

  test("незнакомый язык профиля → запасной язык агента", () => {
    // Турок или казах увидит узбекский, если агент настроен на узбекский, —
    // это ближе, чем английский по умолчанию.
    expect(startGreeting("Replyra", "tr", "uz")).toContain("Assalomu")
    expect(startGreeting("Replyra", "kk", "ru")).toContain("Здравствуйте")
  })

  test("профиль не прислал язык → запасной язык агента", () => {
    expect(startGreeting("Replyra", null, "ru")).toContain("Здравствуйте")
    expect(startGreeting("Replyra", undefined, "en")).toContain("Hello")
  })

  test("нет вообще ничего → узбекский, язык продукта по умолчанию", () => {
    expect(startGreeting("Replyra", null, null)).toContain("Assalomu")
  })
})

describe("текст приветствия", () => {
  test("представляется именем агента", () => {
    expect(startGreeting("Барака́т", "ru", "ru")).toContain("Барака́т")
    expect(startGreeting("Barakat", "uz", "uz")).toContain("Barakat")
  })

  test("зовёт задать вопрос, а не обрывается на приветствии", () => {
    // Человек, приславший /start, ждёт подсказки «что дальше». Голое «Привет!»
    // оставляет его в тупике, поэтому в каждом языке должен быть призыв спросить.
    const invite: Record<string, RegExp> = {
      ru: /спрашивайте/i,
      uz: /so‘rang|so'rang/i,
      en: /ask me/i,
    }
    for (const lang of ["ru", "uz", "en"] as const) {
      expect(startGreeting("Replyra", lang, "ru")).toMatch(invite[lang])
    }
  })

  test("честно говорит, что передаст человеку — это обещание продукта", () => {
    expect(startGreeting("Replyra", "ru", "ru")).toMatch(/передам/i)
    expect(startGreeting("Replyra", "en", "en")).toMatch(/human/i)
  })
})
