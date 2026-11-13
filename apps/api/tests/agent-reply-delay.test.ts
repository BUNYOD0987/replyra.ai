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
 * Пауза перед ответом: сколько секунд агент ждёт, не допишет ли клиент ещё.
 * Настройка владельца; 0 — не ждать вовсе.
 */

let email: string
let cookie: string
let agentId: string

const json = (c: string) => ({ "Content-Type": "application/json", cookie: c })

async function put(body: Record<string, unknown>) {
  return fetch(`${API_URL}/agents/${agentId}`, {
    method: "PUT",
    headers: json(cookie),
    body: JSON.stringify({ name: "Delay Agent", ...body }),
  })
}

async function current(): Promise<number | undefined> {
  const res = await fetch(`${API_URL}/agents/${agentId}`, { headers: { cookie } })
  return ((await res.json()) as { replyDelaySec?: number }).replyDelaySec
}

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: json(cookie),
    body: JSON.stringify({ name: "Delay Agent", language: "ru" }),
  })
  agentId = ((await res.json()) as { id: string }).id
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("новый агент ждёт 4 секунды по умолчанию", async () => {
  expect(await current()).toBe(4)
})

test("владелец меняет паузу и может выключить её совсем", async () => {
  expect((await put({ replyDelaySec: 8 })).status).toBe(200)
  expect(await current()).toBe(8)

  expect((await put({ replyDelaySec: 0 })).status).toBe(200)
  expect(await current()).toBe(0)
})

test("сохранение формы без этого поля паузу не сбрасывает", async () => {
  await put({ replyDelaySec: 2 })
  expect((await put({ tone: "formal" })).status).toBe(200)
  expect(await current()).toBe(2)
})

test("пауза вне разумных пределов не принимается", async () => {
  await put({ replyDelaySec: 2 })
  // Минута молчания перед каждым ответом — это уже не «дождаться вопроса».
  for (const bad of [60, -1, 2.5, "abc", null]) {
    expect([bad, (await put({ replyDelaySec: bad })).status]).toEqual([bad, 422])
  }
  expect(await current()).toBe(2)
})
