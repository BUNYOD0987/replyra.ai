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
 * «Настроить в чате с ИИ» — POST /agents/setup-chat.
 *
 * Маршрут платный (каждый шаг — вызов модели), поэтому всё, что не похоже на
 * переписку из нашего кабинета, обязано отсекаться ДО модели.
 */

let email: string
let cookie: string

const FIRST = "Здравствуйте! Как называется ваш бизнес и чем вы занимаетесь?"

function post(body: unknown, withCookie = true) {
  return fetch(`${API_URL}/agents/setup-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(withCookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("без входа — 401, до модели дело не доходит", async () => {
  const res = await post(
    {
      locale: "ru",
      turns: [
        { role: "assistant", text: FIRST },
        { role: "user", text: "Bolajon" },
      ],
    },
    false,
  )
  expect(res.status).toBe(401)
})

test("переписка обязана кончаться ответом владельца", async () => {
  const res = await post({ locale: "ru", turns: [{ role: "assistant", text: FIRST }] })
  expect(res.status).toBe(400)
  expect(await res.json()).toEqual({ error: "invalid_turns" })
})

test("чужой язык, пустая переписка и слишком длинный ответ не проходят схему", async () => {
  const turns = [
    { role: "assistant", text: FIRST },
    { role: "user", text: "Bolajon" },
  ]
  expect((await post({ locale: "de", turns })).status).toBe(422)
  expect((await post({ locale: "ru", turns: [] })).status).toBe(422)
  expect(
    (await post({ locale: "ru", turns: [{ role: "user", text: "я".repeat(1001) }] })).status,
  ).toBe(422)
})

test("ответов больше, чем длится интервью, — 400", async () => {
  // Семь ответов в двенадцати репликах: схема по длине их пропускает, счёт — нет.
  const turns = [
    ...Array.from({ length: 7 }, (_, i) => ({ role: "user", text: `ответ ${i}` })),
    ...Array.from({ length: 4 }, () => ({ role: "assistant", text: "вопрос?" })),
    { role: "user", text: "последний" },
  ]
  const res = await post({ locale: "ru", turns })
  expect(res.status).toBe(400)
})

test("«вопрос» длиннее, чем модель умеет задавать, — 400: это не наша переписка", async () => {
  const res = await post({
    locale: "ru",
    turns: [
      { role: "assistant", text: "в".repeat(601) },
      { role: "user", text: "Bolajon" },
    ],
  })
  expect(res.status).toBe(400)
})

test.skipIf(!process.env.AI_GATEWAY_API_KEY)(
  "живая модель: сначала вопрос, по «закончить» — черновик с названием и фактами владельца",
  async () => {
    const turns = [
      { role: "assistant", text: FIRST },
      { role: "user", text: "Bolajon, магазин детской одежды в Ташкенте, Чиланзар 9-12" },
    ]
    const ask = await post({ locale: "ru", turns })
    expect(ask.status).toBe(200)
    const step = await ask.json()
    expect(step.done).toBe(false)
    expect(typeof step.question).toBe("string")
    expect(step.question.length).toBeGreaterThan(5)
    expect(Array.isArray(step.suggestions)).toBe(true)

    const fin = await post({
      locale: "ru",
      finish: true,
      turns: [
        ...turns,
        { role: "assistant", text: step.question },
        { role: "user", text: "Работаем каждый день с 10 до 21, доставка 25 000 сум" },
      ],
    })
    expect(fin.status).toBe(200)
    const done = await fin.json()
    expect(done.done).toBe(true)
    expect(done.draft.name).toBe("Bolajon")
    expect(done.draft.businessType).toBe("shop")
    // Цифры владельца не теряются и не «округляются» в общие слова.
    expect(done.draft.about.join(" ")).toContain("25 000")
  },
  30_000,
)
