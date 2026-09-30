import { describe, expect, test } from "bun:test"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import { buildManifest } from "./web-manifest"

const MESSAGES = { uz, ru, en } as const

const manifestFor = (locale: keyof typeof MESSAGES) =>
  buildManifest(locale, (key) => MESSAGES[locale].manifest[key])

describe("манифест приложения — на языке страницы", () => {
  test("с /uz ставится узбекское приложение и открывает узбекский кабинет", () => {
    const m = manifestFor("uz")
    expect(m.lang).toBe("uz")
    expect(m.start_url).toBe("/uz/app/dashboard")
    expect(m.description).toBe(uz.manifest.description)
    expect(m.shortcuts?.map((s) => [s.name, s.url])).toEqual([
      [uz.manifest.conversations, "/uz/app/conversations"],
      [uz.manifest.knowledge, "/uz/app/knowledge"],
    ])
  })

  test("у каждого языка — свои описание и ярлыки", () => {
    const descriptions = new Set(
      (["uz", "ru", "en"] as const).map((l) => manifestFor(l).description),
    )
    expect(descriptions.size).toBe(3)
  })

  test("личность, имя и scope одни на все языки", () => {
    for (const locale of ["uz", "ru", "en"] as const) {
      const m = manifestFor(locale)
      // Прежний start_url — так уже установленные копии знают приложение.
      expect(m.id).toBe("/ru/app/dashboard")
      expect(m.name).toBe("Replyra.AI")
      expect(m.short_name).toBe("Replyra")
      // Вход и смена языка — внутри приложения, без адресной строки.
      expect(m.scope).toBe("/")
    }
  })
})
