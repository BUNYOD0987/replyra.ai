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
 * «Пробелов нет» и «ещё ничего не спрашивали» — разные вещи, и кабинет обязан
 * их различать. Пока ответ был голым массивом, различить их было нечем, и
 * свежему воркспейсу писали «бот находил ответ на всё» — про то, чего не было.
 */

let email: string
let cookie: string

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  // Агент провизионит воркспейс — без него /knowledge/gaps отвечает 403.
  await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Gaps Agent", language: "ru" }),
  })
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("у воркспейса без диалогов hasConversations = false", async () => {
  const res = await fetch(`${API_URL}/knowledge/gaps`, { headers: { cookie } })
  expect(res.status).toBe(200)

  const body = await res.json()
  expect(body.hasConversations).toBe(false)
  expect(body.gaps).toEqual([])
})

test("GET /knowledge/gaps без авторизации → 401", async () => {
  const res = await fetch(`${API_URL}/knowledge/gaps`)
  expect(res.status).toBe(401)
})
