import { describe, expect, test } from "bun:test"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import { fillTemplate, hasTemplatePlaceholder } from "./prompt-template"

// Настоящие тексты заготовок из всех трёх языков: проверка регулярки на
// выдуманной строке и пропустила русскую заготовку в прошлый раз.
const templates = [ru, uz, en].flatMap((m) =>
  Object.values(m.agents.templates).map((tpl) => tpl.text),
)

describe("заготовки инструкции агента", () => {
  test("в каждой заготовке есть место под название — и предупреждение его видит", () => {
    expect(templates).toHaveLength(9)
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
