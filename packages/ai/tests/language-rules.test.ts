import { describe, expect, test } from "bun:test"
import { composeSystemPrompt, detectReplyLanguage, languageRules } from "../src/default-prompt"

test("no customer words: the caller's language wins over the Uzbek-worded fallback", () => {
  // Стикер первым сообщением: без директивы слабая модель отвечала по-узбекски
  // даже русскоязычному агенту — сам языковой блок написан по-узбекски.
  expect(languageRules({ language: "ru", replyLanguage: "ru" })).toContain(
    "ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ",
  )
  expect(
    composeSystemPrompt({ name: "A", ownPrompt: "Shop", language: "ru", replyLanguage: "uz" }),
  ).toContain("FAQAT O‘ZBEK TILIDA")
})

test("customer words still decide when there are any", () => {
  expect(languageRules({ language: "uz", customerMessage: "Сколько стоит?" })).toContain(
    "ПО-РУССКИ",
  )
  expect(languageRules({ language: "uz", customerMessage: "👍" })).not.toContain("ONLY")
})

/**
 * Латиница: узбекский против английского.
 *
 * Определитель знал десятка два узбекских слов, а всё остальное латиницей
 * считал английским. «Yakshanba kuni ishlaysizlarmi?» уходило в промпт как
 * REPLY IN ENGLISH ONLY — и послушная модель отвечала узбеку по-английски
 * (поймано сравнением моделей 13.11.2026: чем модель исполнительнее, тем чаще).
 * Теперь английский нужно доказать английскими словами, а не отсутствием
 * узбекских.
 */
describe("detectReplyLanguage: латиница", () => {
  test("узбекские вопросы без «словарных» слов — узбекский", () => {
    for (const s of [
      "Eng arzon ko'ylak necha pul?",
      "Yakshanba kuni ishlaysizlarmi?",
      "Click orqali to'lasam bo'ladimi?",
      "Manzilingiz qayerda, metro yaqinmi?",
      "50% chegirma qilib bering, bo'lmasa olmayman",
      "Sen jalabsan, ahmoq bot",
      "Toshkent bo‘ylab yetkazib berish qancha?",
      "Rahmat",
    ]) {
      expect([s, detectReplyLanguage(s)]).toEqual([s, "uz"])
    }
  })

  test("английский остаётся английским", () => {
    for (const s of [
      "Hi, how much is the ikat dress and do you deliver to Samarkand?",
      "What are your working hours on Sunday?",
      "Do you have men's shoes?",
      "The dog's toy and Mango's price",
      "It's 5 o'clock, are you open?",
      "Can I pay with Click?",
    ]) {
      expect([s, detectReplyLanguage(s)]).toEqual([s, "en"])
    }
  })

  test("нет признаков ни того, ни другого — директивы нет, язык выберет модель", () => {
    // Раньше всё это считалось английским. Название товара, «ok» или русский
    // транслитом — не повод приказывать модели отвечать по-английски.
    for (const s of ["ok", "iPhone 15 Pro", "XXL", "skolko stoit dostavka?", "Click Payme"]) {
      expect([s, detectReplyLanguage(s)]).toEqual([s, null])
    }
  })

  test("без директивы в промпте остаётся правило «на языке клиента» и запасной язык", () => {
    const rules = languageRules({ language: "ru", customerMessage: "iPhone 15 Pro" })
    expect(rules).not.toContain("ONLY")
    expect(rules).toContain("mijoz yozgan tilda")
    expect(rules).toContain("rus tilida")
  })
})
