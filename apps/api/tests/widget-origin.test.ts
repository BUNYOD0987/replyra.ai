import { expect, test } from "bun:test"
import type { Widget } from "@replyra/db/schema"
import { originAllowed, parseAllowedOrigins } from "../src/services/widget-origins"

const w = (allowedOrigins: string) => ({ allowedOrigins }) as Widget

/**
 * Список разрешённых сайтов заполняет владелец руками, в свободном текстовом
 * поле. Он пишет домен так, как привык — «example.uz», «https://example.uz/»,
 * иногда с http и путём. Сравнение шло строгим равенством origin, и любая из
 * этих форм молча выключала виджет на его же сайте: сервер отвечал 403,
 * которого посетитель никогда не увидит.
 *
 * При этом послабление не должно превращаться в дыру: подстрочное сравнение
 * пропустило бы example.uz.attacker.com.
 */
test.each([
  ["example.uz", "https://example.uz", true],
  ["example.uz", "https://www.example.uz", true],
  ["www.example.uz", "https://example.uz", true],
  ["https://example.uz/", "https://example.uz", true],
  ["http://example.uz/catalog", "https://example.uz", true],
  ["example.uz, shop.uz", "https://shop.uz", true],
  ["пекарня.уз", "https://xn--80ajpngj0i.xn--g1ax", true],
  ["localhost:3000", "http://localhost:3000", true],
  ["127.0.0.1:8080", "http://127.0.0.1:8080", true],
  ["example.uz", "https://evil.uz", false],
  ["example.uz", "https://example.uz.attacker.com", false],
  ["example.uz", "https://sub.example.uz", false],
])("allow=%p origin=%p → %p", (allow, origin, want) => {
  expect(originAllowed(w(allow as string), origin as string)).toBe(want)
})

test("пустой список означает «любой сайт» — владелец ещё вставляет сниппет", () => {
  expect(originAllowed(w(""), "https://anything.uz")).toBe(true)
  expect(originAllowed(w("  , ,"), "https://anything.uz")).toBe(true)
})

test("без Origin запрос отклоняется, если список задан", () => {
  expect(originAllowed(w("example.uz"), null)).toBe(false)
})

/**
 * Дыра, найденная QA: владелец вписал в поле «мой магазин пекарня», сохранил —
 * предупреждение «пока список пуст, виджет ответит с любого сайта» исчезло,
 * ведь поле не пустое. А сервер выбросил запись как непонятную, счёл список
 * пустым и открыл виджет всему интернету. Владелец думал, что закрылся, и был
 * открыт. Непустой список без единого домена — это ошибка, а не «пусто»:
 * запрещаем.
 */
test("в списке только мусор — виджет закрыт для всех, а не открыт", () => {
  for (const junk of ["мой магазин пекарня", "пекарня", "123", "не сайт, тоже не сайт"]) {
    expect(originAllowed(w(junk), "https://evil.example.com")).toBe(false)
    expect(originAllowed(w(junk), null)).toBe(false)
  }
})

test("мусор рядом с настоящим доменом не мешает этому домену", () => {
  const list = w("мой магазин, example.uz")
  expect(originAllowed(list, "https://example.uz")).toBe(true)
  expect(originAllowed(list, "https://evil.example.com")).toBe(false)
})

test("разбор списка называет невалидные записи так, как их ввёл владелец", () => {
  expect(parseAllowedOrigins("example.uz, мой магазин пекарня ,https://shop.uz/")).toEqual({
    entries: ["example.uz", "мой магазин пекарня", "https://shop.uz/"],
    hosts: ["example.uz", "shop.uz"],
    invalid: ["мой магазин пекарня"],
  })
  expect(parseAllowedOrigins(" , ")).toEqual({ entries: [], hosts: [], invalid: [] })
})

/**
 * Что НЕ считается доменом. Парсер URL слишком снисходителен: «пекарня»
 * превращается в хост xn--80ajpngj0i, «123» — в IP 0.0.0.123. Без отдельной
 * проверки такой мусор проходил бы как «домен» и сохранялся бы молча.
 */
test.each([
  "пекарня",
  "мой магазин пекарня",
  "123",
  "0x7f.0.0.1",
  "exa mple.uz",
  "-example.uz",
  "example.u",
  "user:pass@example.uz",
  "ftp://example.uz",
])("%p — не домен", (entry) => {
  expect(parseAllowedOrigins(entry).invalid).toEqual([entry])
})

/**
 * Страница чата /c/<ключ> живёт на нашем сайте (WEB_URL) — на неё ведёт
 * QR-табличка. Список владельца ограничивает чужие сайты и не должен закрывать
 * ему собственную страницу чата.
 */
test("our own site is always allowed — the chat page lives there", () => {
  const prev = process.env.WEB_URL
  process.env.WEB_URL = "https://replyra.example"
  try {
    expect(originAllowed(w("shop.uz"), "https://replyra.example")).toBe(true)
    // Чужой сайт список по-прежнему режет, и похожий хост — тоже.
    expect(originAllowed(w("shop.uz"), "https://evil.uz")).toBe(false)
    expect(originAllowed(w("shop.uz"), "https://replyra.example.attacker.com")).toBe(false)
    // Список из одного мусора закрыт для чужих, но не для нашей страницы.
    expect(originAllowed(w("мой магазин"), "https://replyra.example")).toBe(true)
    expect(originAllowed(w("мой магазин"), "https://shop.uz")).toBe(false)
  } finally {
    process.env.WEB_URL = prev
  }
})
