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
 * Подключение канала принимает агента только из своего воркспейса.
 *
 * Bitrix24 и amoCRM это проверяли, а Instagram, WhatsApp и оба входа Telegram
 * — нет: чужой или несуществующий agentId уезжал в OAuth-state (или сразу в
 * строку бота), канал выглядел подключённым, а воркер молча выбрасывал все
 * сообщения — агента с таким id в воркспейсе нет. Проверка стоит первой, до
 * лимитов и внешних вызовов: для Telegram это getMe/setWebhook и отправка
 * кода на телефон.
 */

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let agentB: string

const post = (path: string, body: unknown, cookie: string) =>
  fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  })

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
  const res = await post("/agents", { name: "Agent B", language: "uz" }, cookieB)
  agentB = (await res.json()).id
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

const cases: Array<[string, (agentId: string) => unknown]> = [
  ["/instagram/accounts", (agentId) => ({ agentId })],
  ["/whatsapp/accounts", (agentId) => ({ agentId })],
  ["/telegram/bots", (agentId) => ({ agentId, token: "123456:not-a-real-token" })],
  ["/telegram/accounts/login", (agentId) => ({ agentId, phone: "+998900000000" })],
]

for (const [path, body] of cases) {
  test(`${path}: агент чужого воркспейса → 404 agent_not_found`, async () => {
    const res = await post(path, body(agentB), cookieA)
    expect(res.status).toBe(404)
    expect((await res.json()).error).toBe("agent_not_found")
  })

  test(`${path}: несуществующий агент → 404 agent_not_found`, async () => {
    const res = await post(path, body("00000000-0000-0000-0000-000000000000"), cookieA)
    expect(res.status).toBe(404)
    expect((await res.json()).error).toBe("agent_not_found")
  })
}
