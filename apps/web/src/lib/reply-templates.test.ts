import { describe, expect, test } from "bun:test"
import {
  REPLY_TEMPLATE_LIMIT as DB_LIMIT,
  REPLY_TEMPLATE_TEXT_MAX as DB_TEXT_MAX,
  REPLY_TEMPLATE_TITLE_MAX as DB_TITLE_MAX,
} from "../../../../packages/db/src/schema/reply-templates"
import {
  REPLY_MAX,
  REPLY_TEMPLATE_LIMIT,
  REPLY_TEMPLATE_TEXT_MAX,
  REPLY_TEMPLATE_TITLE_MAX,
  insertTemplate,
  templatePreview,
} from "./reply-templates"

test("потолки шаблонов в кабинете и в базе совпадают", () => {
  expect(REPLY_TEMPLATE_LIMIT).toBe(DB_LIMIT)
  expect(REPLY_TEMPLATE_TITLE_MAX).toBe(DB_TITLE_MAX)
  expect(REPLY_TEMPLATE_TEXT_MAX).toBe(DB_TEXT_MAX)
  // Шаблон обязан помещаться в одно сообщение оператора.
  expect(REPLY_TEMPLATE_TEXT_MAX).toBeLessThanOrEqual(REPLY_MAX)
})

describe("вставка шаблона в поле ответа", () => {
  test("в пустое поле — шаблон как есть, с переносами строк", () => {
    expect(insertTemplate("", "Чиланзар 9-12\nС 10 до 21")).toBe("Чиланзар 9-12\nС 10 до 21")
    expect(insertTemplate("   \n", "Адрес")).toBe("Адрес")
  })

  test("набранное не затирается: шаблон дописывается с новой строки", () => {
    expect(insertTemplate("Здравствуйте, Азиз!  ", "Наш адрес: Чиланзар 9-12")).toBe(
      "Здравствуйте, Азиз!\nНаш адрес: Чиланзар 9-12",
    )
  })

  test("итог не длиннее одного сообщения", () => {
    const out = insertTemplate("я".repeat(3990), "т".repeat(100))
    expect(out).toHaveLength(REPLY_MAX)
    expect(out.startsWith("я".repeat(3990))).toBe(true)
  })
})

test("подпись в списке: одна строка, длинная — с многоточием", () => {
  expect(templatePreview("Чиланзар 9-12\n\nС 10 до 21")).toBe("Чиланзар 9-12 С 10 до 21")
  const long = templatePreview("слово ".repeat(40), 30)
  expect(long.length).toBeLessThanOrEqual(30)
  expect(long.endsWith("…")).toBe(true)
})
