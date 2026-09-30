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
 * Лимиты тарифа держатся и под параллельными запросами.
 *
 * Проверка «сколько уже есть» и вставка шли раздельно: пять одновременных
 * POST /agents на тарифе с лимитом 1 давали двух агентов, четыре POST /widgets
 * на одного агента — четыре виджета. Из интерфейса двойной клик закрыт
 * блокировкой кнопок, но прямыми запросами лимит обходился.
 */

let email: string
let cookie: string

const post = (path: string, body: unknown) =>
  fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  })

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("параллельные POST /agents на Free (1 агент): создаётся ровно один", async () => {
  const codes = await Promise.all(
    [1, 2, 3, 4, 5].map((n) => post("/agents", { name: `Race ${n}`, language: "ru" })),
  ).then((rs) => rs.map((r) => r.status))
  expect(codes.filter((c) => c === 201)).toHaveLength(1)
  expect(codes.filter((c) => c === 403)).toHaveLength(4)

  const agents = await (await fetch(`${API_URL}/agents`, { headers: { cookie } })).json()
  expect(agents).toHaveLength(1)
})

test("параллельные POST /widgets на одного агента: один виджет, остальным 409", async () => {
  const [agent] = await (await fetch(`${API_URL}/agents`, { headers: { cookie } })).json()
  const codes = await Promise.all(
    [1, 2, 3, 4].map(() => post("/widgets", { agentId: agent.id })),
  ).then((rs) => rs.map((r) => r.status))
  expect(codes.filter((c) => c === 201)).toHaveLength(1)
  expect(codes.filter((c) => c === 409)).toHaveLength(3)

  const { widgets } = await (await fetch(`${API_URL}/widgets`, { headers: { cookie } })).json()
  expect(widgets).toHaveLength(1)
})
