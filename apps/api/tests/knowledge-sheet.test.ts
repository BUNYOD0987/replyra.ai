import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import {
  API_URL,
  afterAll,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers"

/**
 * Google Таблица как источник базы знаний: владелец вставляет ссылку.
 */
let email: string
let cookie: string
const created: string[] = []

// Синтаксически настоящий id, таблицы с которым нет: воркер, если успеет
// взяться за источник, получит от Google отказ и пометит его ошибкой.
const LINK =
  "https://docs.google.com/spreadsheets/d/1TestSheetDoesNotExist_0000000000000000000000/edit#gid=5"

const add = (body: unknown, c: string | null = cookie) =>
  fetch(`${API_URL}/knowledge/sources/sheet`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(c ? { cookie: c } : {}) },
    body: JSON.stringify(body),
  })

async function sheetSources() {
  const res = await fetch(`${API_URL}/knowledge/sources`, { headers: { cookie } })
  const list = (await res.json()) as Array<{ id: string; type: string; name: string }>
  return list.filter((s) => s.type === "sheet")
}

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
})

afterAll(async () => {
  for (const id of created) {
    await db.delete(schema.knowledgeSources).where(eq(schema.knowledgeSources.id, id))
  }
  await cleanupByEmail(email)
})

test("ссылка на Google Таблицу становится источником типа sheet", async () => {
  const res = await add({ url: LINK })
  expect(res.status).toBe(201)
  const src = (await res.json()) as { id: string; type: string; name: string; metaJson: string }
  created.push(src.id)

  expect(src.type).toBe("sheet")
  // В описании хранится исходная ссылка: по ней воркер собирает адрес выгрузки.
  expect(JSON.parse(src.metaJson).url).toBe(LINK)
  expect((await sheetSources()).map((s) => s.id)).toContain(src.id)
})

test("не таблица — отказ, источник не создаётся", async () => {
  const before = (await sheetSources()).length
  for (const url of [
    "https://example.com/price.csv",
    "https://docs.google.com/document/d/abc/edit",
    "https://docs.google.com.evil.example/spreadsheets/d/abc/edit",
    "просто текст",
  ]) {
    const res = await add({ url })
    expect([url, res.status]).toEqual([url, 400])
    expect(((await res.json()) as { error: string }).error).toBe("invalid_sheet_url")
  }
  expect((await sheetSources()).length).toBe(before)
})

test("без входа добавить таблицу нельзя", async () => {
  expect((await add({ url: LINK }, null)).status).toBe(401)
})
