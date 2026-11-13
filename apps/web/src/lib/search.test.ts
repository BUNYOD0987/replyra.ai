import { expect, test } from "bun:test"
import { SEARCH_MIN as API_MIN } from "../../../api/src/services/search"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import { SEARCH_MIN, SEARCH_PAGES, filterPages, isSearchShortcut, moveIndex } from "./search"

test("порог запроса к серверу — тот же, что у API", () => {
  expect(SEARCH_MIN).toBe(API_MIN)
})

test("у каждого раздела палитры есть подпись в меню на трёх языках", () => {
  for (const m of [ru, uz, en]) {
    for (const p of SEARCH_PAGES) {
      expect(String(m.sidebar[p.key]).length).toBeGreaterThan(1)
    }
  }
})

test("разделы фильтруются по названию без учёта регистра; пустой запрос — все", () => {
  const pages = [{ label: "Склад" }, { label: "База знаний" }, { label: "Заказы" }]
  expect(filterPages(pages, "")).toHaveLength(3)
  expect(filterPages(pages, "  ЗНАН ")).toEqual([{ label: "База знаний" }])
  expect(filterPages(pages, "зак")).toEqual([{ label: "Заказы" }])
  expect(filterPages(pages, "xyz")).toEqual([])
})

test("стрелки ходят по кругу и не падают на пустом списке", () => {
  expect(moveIndex(0, 5, 1)).toBe(1)
  expect(moveIndex(4, 5, 1)).toBe(0)
  expect(moveIndex(0, 5, -1)).toBe(4)
  expect(moveIndex(0, 0, 1)).toBe(0)
})

test("сочетание — ⌘K или Ctrl+K, в любой раскладке регистра, без Shift и Alt", () => {
  const base = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }
  expect(isSearchShortcut({ ...base, key: "k", metaKey: true })).toBe(true)
  expect(isSearchShortcut({ ...base, key: "K", ctrlKey: true })).toBe(true)
  expect(isSearchShortcut({ ...base, key: "k" })).toBe(false)
  expect(isSearchShortcut({ ...base, key: "k", ctrlKey: true, shiftKey: true })).toBe(false)
  expect(isSearchShortcut({ ...base, key: "j", metaKey: true })).toBe(false)
})
