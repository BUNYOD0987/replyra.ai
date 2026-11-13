import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { cleanReplyTemplate } from "../src/services/reply-templates"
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
 * Шаблоны ответов оператора — /reply-templates: готовые тексты, которые
 * владелец вставляет в диалог, когда отвечает клиенту сам.
 */

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let templateId: string

const call = (method: string, path: string, cookie: string, body?: unknown) =>
  fetch(`${API_URL}/reply-templates${path}`, {
    method,
    headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("без входа — 401 на чтение и запись", async () => {
  expect((await fetch(`${API_URL}/reply-templates`)).status).toBe(401)
  const res = await fetch(`${API_URL}/reply-templates`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Адрес", text: "Чиланзар" }),
  })
  expect(res.status).toBe(401)
})

test("новый воркспейс: шаблонов нет, потолок известен кабинету", async () => {
  const data = await (await call("GET", "", cookieA)).json()
  expect(data).toEqual({ templates: [], limit: schema.REPLY_TEMPLATE_LIMIT })
})

test("создание: название и текст очищаются, переносы строк в тексте остаются", async () => {
  const res = await call("POST", "", cookieA, {
    title: "  Адрес   и  часы ",
    text: "  Ташкент, Чиланзар 9-12  \r\n\r\n\r\n\r\nКаждый день с 10 до 21  ",
  })
  expect(res.status).toBe(201)
  const created = await res.json()
  expect(created.title).toBe("Адрес и часы")
  expect(created.text).toBe("Ташкент, Чиланзар 9-12\n\nКаждый день с 10 до 21")
  templateId = created.id

  const list = await (await call("GET", "", cookieA)).json()
  expect(list.templates.map((x: { id: string }) => x.id)).toEqual([templateId])
})

test("название из знаков препинания и пустой текст не сохраняются", async () => {
  for (const body of [
    { title: "..", text: "текст" },
    { title: "А", text: "текст" },
    { title: "Адрес", text: "   \n  " },
    { title: "Я".repeat(61), text: "текст" },
    { title: "Адрес", text: "т".repeat(2001) },
  ]) {
    const res = await call("POST", "", cookieA, body)
    expect(res.status).toBe(400)
  }
  expect((await (await call("GET", "", cookieA)).json()).templates).toHaveLength(1)
})

test("правка меняет текст и не меняет порядок списка", async () => {
  const second = await (
    await call("POST", "", cookieA, { title: "Реквизиты", text: "Карта 8600 …" })
  ).json()
  const res = await call("PUT", `/${templateId}`, cookieA, { title: "Адрес", text: "Юнусабад 4" })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ id: templateId, title: "Адрес", text: "Юнусабад 4" })
  const list = await (await call("GET", "", cookieA)).json()
  expect(list.templates.map((x: { id: string }) => x.id)).toEqual([templateId, second.id])
})

test("чужой воркспейс шаблон не видит, не правит и не удаляет", async () => {
  expect((await (await call("GET", "", cookieB)).json()).templates).toEqual([])
  const put = await call("PUT", `/${templateId}`, cookieB, { title: "Взлом", text: "чужой текст" })
  expect(put.status).toBe(404)
  expect((await call("DELETE", `/${templateId}`, cookieB)).status).toBe(404)
  const mine = await (await call("GET", "", cookieA)).json()
  expect(mine.templates[0]).toMatchObject({ id: templateId, text: "Юнусабад 4" })
})

test("удаление: 204, повторно — 404", async () => {
  expect((await call("DELETE", `/${templateId}`, cookieA)).status).toBe(204)
  expect((await call("DELETE", `/${templateId}`, cookieA)).status).toBe(404)
  expect((await (await call("GET", "", cookieA)).json()).templates).toHaveLength(1)
})

test("потолок: тридцать первый шаблон не создаётся", async () => {
  const [ws] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .innerJoin(schema.user, eq(schema.user.id, schema.workspaces.ownerId))
    .where(eq(schema.user.email, emailB))
  await db.insert(schema.replyTemplates).values(
    Array.from({ length: schema.REPLY_TEMPLATE_LIMIT }, (_, i) => ({
      workspaceId: ws.id,
      title: `Шаблон ${i + 1}`,
      text: "текст",
    })),
  )
  const res = await call("POST", "", cookieB, { title: "Лишний", text: "текст" })
  expect(res.status).toBe(409)
  expect(await res.json()).toEqual({ error: "template_limit", limit: schema.REPLY_TEMPLATE_LIMIT })
})

test("очистка ввода: одно правило для создания и правки", () => {
  expect(cleanReplyTemplate({ title: " Привет ", text: " Здравствуйте! \n" })).toEqual({
    ok: true,
    value: { title: "Привет", text: "Здравствуйте!" },
  })
  expect(cleanReplyTemplate({ title: "—", text: "x" })).toEqual({
    ok: false,
    error: "invalid_title",
  })
  expect(cleanReplyTemplate({ title: "Адрес", text: "" })).toEqual({
    ok: false,
    error: "invalid_text",
  })
  // Ровно на границе — проходит.
  expect(cleanReplyTemplate({ title: "Я".repeat(60), text: "т".repeat(2000) }).ok).toBe(true)
})
