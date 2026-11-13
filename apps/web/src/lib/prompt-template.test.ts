import { describe, expect, test } from "bun:test"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import {
  PROMPT_TEMPLATES,
  composeSetupPrompt,
  fillTemplate,
  hasTemplatePlaceholder,
  linesOf,
  templateForBusinessType,
} from "./prompt-template"

// Настоящие тексты заготовок из всех трёх языков: проверка регулярки на
// выдуманной строке и пропустила русскую заготовку в прошлый раз.
const templates = [ru, uz, en].flatMap((m) =>
  Object.values(m.agents.templates).map((tpl) => tpl.text),
)

describe("заготовки инструкции агента", () => {
  test("у каждого типа бизнеса из списка формы есть название и текст на всех трёх языках", () => {
    // Список в форме и тексты в словарях живут отдельно: забытый ключ показал
    // бы владельцу «agents.templates.clinic.label» вместо кнопки.
    for (const m of [ru, uz, en]) {
      expect(Object.keys(m.agents.templates).sort()).toEqual([...PROMPT_TEMPLATES].sort())
      for (const tpl of Object.values(m.agents.templates)) {
        expect(tpl.label.length).toBeGreaterThan(2)
        expect(tpl.text.length).toBeGreaterThan(150)
      }
    }
    expect(PROMPT_TEMPLATES).toHaveLength(9)
  })

  test("клиника: агенту прямо запрещено ставить диагнозы и советовать лечение", () => {
    expect(ru.agents.templates.clinic.text).toMatch(/Диагнозы не ставь.*лекарства не советуй/)
    expect(uz.agents.templates.clinic.text).toMatch(/Tashxis qoʻyma.*dori tavsiya qilma/)
    expect(en.agents.templates.clinic.text).toMatch(/Do not diagnose.*medication/)
    for (const m of [ru, uz, en]) expect(m.agents.templates.clinic.text).toContain("103")
  })

  test("в каждой заготовке есть место под название — и предупреждение его видит", () => {
    expect(templates).toHaveLength(27)
    for (const text of templates) expect(hasTemplatePlaceholder(text)).toBe(true)
  })

  test("после подстановки заготовки не остаётся", () => {
    for (const text of templates) {
      const filled = fillTemplate(text, "Barakat")
      expect(filled).toContain("«Barakat»")
      expect(hasTemplatePlaceholder(filled)).toBe(false)
    }
  })

  test("название подставляется как есть — без разбора $-шаблонов и без повторной замены", () => {
    for (const name of [
      "Top$&",
      "Cash$$Shop",
      "A$`B",
      "NAME Store",
      "NOMI savdo",
      "НАЗВАНИЕ-плюс",
    ]) {
      const filled = fillTemplate(ru.agents.templates.shop.text, name)
      expect(filled).toContain(`«${name}»`)
      expect(filled.split(name)).toHaveLength(2)
    }
  })

  test("русская заготовка без ёлочек тоже ловится, обычный текст — нет", () => {
    expect(hasTemplatePlaceholder("Ты — консультант магазина НАЗВАНИЕ.")).toBe(true)
    expect(hasTemplatePlaceholder("Ты — консультант магазина «Barakat».")).toBe(false)
    expect(hasTemplatePlaceholder("You are the NAME tag helper")).toBe(false)
  })
})

/**
 * «Настроить в чате с ИИ»: инструкция собирается из нашей заготовки и
 * пожеланий владельца, а не пишется моделью с нуля.
 */
describe("инструкция агента из интервью", () => {
  test("общая заготовка для «другого» бизнеса есть на трёх языках и с местом под название", () => {
    for (const m of [ru, uz, en]) {
      const generic = m.agents.setupChat.generic
      expect(generic.length).toBeGreaterThan(150)
      expect(hasTemplatePlaceholder(generic)).toBe(true)
      expect(hasTemplatePlaceholder(fillTemplate(generic, "Barakat"))).toBe(false)
    }
  })

  test("тип из интервью → заготовка; «other» и незнакомое — общая", () => {
    expect(templateForBusinessType("clinic")).toBe("clinic")
    expect(templateForBusinessType("other")).toBeNull()
    expect(templateForBusinessType("casino")).toBeNull()
  })

  test("правила клиники не теряются, пожелания владельца идут отдельным блоком", () => {
    const prompt = composeSetupPrompt({
      template: ru.agents.templates.clinic.text,
      business: "Shifo Med",
      rules: ["Спрашивай имя и телефон", "Не обещай скидки"],
      rulesTitle: ru.agents.setupChat.rulesTitle,
    })
    expect(prompt).toContain("«Shifo Med»")
    expect(prompt).toContain("Диагнозы не ставь")
    expect(prompt).toEndWith("Пожелания владельца:\n— Спрашивай имя и телефон\n— Не обещай скидки")
    expect(hasTemplatePlaceholder(prompt)).toBe(false)
  })

  test("без пожеланий — только заготовка, без пустого заголовка", () => {
    const prompt = composeSetupPrompt({
      template: ru.agents.templates.shop.text,
      business: "Bolajon",
      rules: [],
      rulesTitle: ru.agents.setupChat.rulesTitle,
    })
    expect(prompt).toBe(fillTemplate(ru.agents.templates.shop.text, "Bolajon"))
  })

  test("поле «по одному в строке»: пустые строки и маркеры списка убираются", () => {
    expect(linesOf("— Ташкент\n\n  - Каждый день с 10 до 21  \n• Click и Payme\n")).toEqual([
      "Ташкент",
      "Каждый день с 10 до 21",
      "Click и Payme",
    ])
  })
})
