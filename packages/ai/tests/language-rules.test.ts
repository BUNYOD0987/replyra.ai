import { expect, test } from "bun:test"
import { composeSystemPrompt, languageRules } from "../src/default-prompt"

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
