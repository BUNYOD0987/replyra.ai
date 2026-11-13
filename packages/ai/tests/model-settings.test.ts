import { describe, expect, test } from "bun:test"
import { DEFAULT_MODEL, FALLBACK_MODEL, modelCallSettings } from "../src/models"

/**
 * Сколько модели «думать» перед ответом.
 *
 * Flash-модели старших тарифов по умолчанию рассуждают перед каждым ответом:
 * 400–500 токенов размышлений на ответ в 60 токенов. Клиент ждал дольше, а
 * владелец платил за размышления больше, чем за сам ответ. Замер 13.11.2026
 * (24 вопроса на узбекском, русском и английском, два прогона): с минимальными
 * размышлениями точность та же, ответ в 1,5 раза быстрее и вдвое дешевле.
 */
describe("modelCallSettings", () => {
  test("Flash-модели тарифов Pro и Business отвечают с минимальными размышлениями", () => {
    for (const model of [
      "google/gemini-3-flash",
      "google/gemini-3.5-flash",
      "google/gemini-3.8-flash",
    ]) {
      expect(modelCallSettings(model)).toEqual({ model, reasoning: "minimal" })
    }
  })

  test("модели, которые не замеряли, работают как раньше — без настройки размышлений", () => {
    // Flash-Lite и так не рассуждает; Pro-модель Enterprise и запасную модель
    // не замеряли — менять их поведение вслепую нельзя.
    for (const model of [DEFAULT_MODEL, "google/gemini-3.1-pro", FALLBACK_MODEL]) {
      expect(modelCallSettings(model)).toEqual({ model })
    }
  })

  test("модель не задана — берётся модель по умолчанию", () => {
    expect(modelCallSettings(null)).toEqual({ model: DEFAULT_MODEL })
    expect(modelCallSettings(undefined)).toEqual({ model: DEFAULT_MODEL })
  })
})
