import { beforeEach, expect, mock, test } from "bun:test"

/**
 * Google Таблица по ссылке: читаем лист как CSV.
 *
 * Сеть подменена: что «ответил Google», задаёт тест. Настоящая выгрузка
 * проверяется вручную на живой таблице — в автотесты внешний сервис не тянем.
 */
const csvBody = (text: string, contentType = "text/csv; charset=utf-8") =>
  Object.assign(new TextEncoder().encode(text), { contentType })

let response = csvBody("")
let fetchError: Error | null = null
const fetched: string[] = []
const shared = await import("@replyra/shared")
mock.module("@replyra/shared", () => ({
  ...shared,
  safeFetch: async (url: string) => {
    fetched.push(url)
    if (fetchError) throw fetchError
    return response
  },
}))
const { extractSourceText } = await import("../src/services/ingest")

const ID = "1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123456789abcdE"
const link = `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=77`

beforeEach(() => {
  response = csvBody("")
  fetchError = null
  fetched.length = 0
})

test("лист читается построчно: каждая строка — товар с подписями из шапки", async () => {
  response = csvBody(
    'Товар,Цена,Наличие\nКроссовки Nike,450 000,есть\n"Куртка, зимняя",890 000,нет\n',
  )
  const text = await extractSourceText("sheet", { url: link })

  expect(text).toContain("Товар: Кроссовки Nike; Цена: 450 000; Наличие: есть")
  // Запятая внутри кавычек — часть названия, а не новая колонка.
  expect(text).toContain("Товар: Куртка, зимняя; Цена: 890 000; Наличие: нет")
})

test("запрос идёт на выгрузку нужного листа, а не на страницу редактирования", async () => {
  response = csvBody("a,b\n1,2\n")
  await extractSourceText("sheet", { url: link })
  expect(fetched).toEqual([`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=77`])
})

test("таблица закрыта: Google отдаёт страницу входа — это отказ, а не «данные»", async () => {
  // Без этой проверки в базу знаний попал бы HTML формы входа со статусом
  // «Готов», и агент отвечал бы по нему.
  response = csvBody("<html><body>Sign in to continue</body></html>", "text/html; charset=utf-8")
  await expect(extractSourceText("sheet", { url: link })).rejects.toThrow("sheet_not_public")
})

test("таблица удалена или доступ отозван (401/403/404) — тот же понятный отказ", async () => {
  for (const status of [401, 403, 404]) {
    fetchError = new Error(`fetch_failed_${status}`)
    await expect(extractSourceText("sheet", { url: link })).rejects.toThrow("sheet_not_public")
  }
})

test("сеть моргнула или Google ответил 5xx — обычная ошибка, её стоит повторить", async () => {
  fetchError = new Error("fetch_failed_503")
  await expect(extractSourceText("sheet", { url: link })).rejects.toThrow("fetch_failed_503")
})

test("в источнике не ссылка на таблицу — отказ без единого запроса наружу", async () => {
  await expect(
    extractSourceText("sheet", { url: "https://evil.example/spreadsheets/d/x/edit" }),
  ).rejects.toThrow("sheet_link_invalid")
  expect(fetched).toEqual([])
})

test("пустой лист — пустой текст: дальше воркер скажет «в источнике нет текста»", async () => {
  response = csvBody("\n\n")
  expect(await extractSourceText("sheet", { url: link })).toBe("")
})
