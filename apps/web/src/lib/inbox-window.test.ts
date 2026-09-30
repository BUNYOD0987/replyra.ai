import { expect, test } from "bun:test"
import { INBOX_MAX, INBOX_PAGE, fetchInboxWindow, inboxWindowSize } from "./inbox-window"

/**
 * Инбокс показывал только 50 последних диалогов: 51-й и старше были
 * недоступны. Окно растёт кнопкой «Показать ещё» и набирается кусками —
 * API отдаёт не больше 200 строк за запрос.
 */

/** Сервер с `total` диалогами, отдающий их страницами, как GET /conversations. */
function server(total: number) {
  const calls: [number, number][] = []
  const all = Array.from({ length: total }, (_, i) => i)
  const fetchPage = async (limit: number, offset: number) => {
    calls.push([limit, offset])
    return all.slice(offset, offset + Math.min(limit, 200))
  }
  return { calls, fetchPage }
}

test("размер окна: целые страницы от одной до потолка, мусор — одна страница", () => {
  expect(inboxWindowSize(undefined)).toBe(INBOX_PAGE)
  expect(inboxWindowSize("abc")).toBe(INBOX_PAGE)
  expect(inboxWindowSize("-5")).toBe(INBOX_PAGE)
  expect(inboxWindowSize("100")).toBe(100)
  expect(inboxWindowSize("101")).toBe(150)
  expect(inboxWindowSize("999999")).toBe(INBOX_MAX)
})

test("51 диалог: первая страница знает, что есть ещё, — одним запросом", async () => {
  const s = server(51)
  const w = await fetchInboxWindow(50, s.fetchPage)
  expect(w?.items).toHaveLength(50)
  expect(w?.hasMore).toBe(true)
  expect(s.calls).toEqual([[51, 0]])
})

test("ровно 50 диалогов — кнопки нет", async () => {
  const w = await fetchInboxWindow(50, server(50).fetchPage)
  expect(w?.items).toHaveLength(50)
  expect(w?.hasMore).toBe(false)
})

test("окно больше 200 набирается кусками до конца списка", async () => {
  const s = server(430)
  const w = await fetchInboxWindow(450, s.fetchPage)
  expect(w?.items).toHaveLength(430)
  expect(w?.items.at(-1)).toBe(429)
  expect(w?.hasMore).toBe(false)
  expect(s.calls).toEqual([
    [200, 0],
    [200, 200],
    [51, 400],
  ])
})

test("сбой первого запроса — ошибка страницы, сбой следующего — то, что пришло", async () => {
  expect(await fetchInboxWindow(50, async () => null)).toBeNull()
  let n = 0
  const w = await fetchInboxWindow(300, async (limit, offset) => {
    n++
    return n === 1 ? Array.from({ length: limit }, (_, i) => offset + i) : null
  })
  expect(w?.items).toHaveLength(200)
  expect(w?.hasMore).toBe(true)
})
