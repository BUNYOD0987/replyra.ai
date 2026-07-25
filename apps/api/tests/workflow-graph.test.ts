import { afterAll, beforeAll, expect, test } from "bun:test"
import { API_URL, cleanupByEmail, cookieValue, register, testEmail } from "./helpers"

let email: string
let cookie: string
let agentId: string

const NODES = JSON.stringify([
  { id: "s", data: { nodeType: "start" } },
  { id: "m", data: { nodeType: "message", config: { text: "привет" } } },
  { id: "c", data: { nodeType: "condition", config: { expression: "text contains да" } } },
])

beforeAll(async () => {
  email = testEmail()
  const reg = await register(email)
  cookie = cookieValue(reg.cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ name: "Граф" }),
  })
  agentId = (await res.json()).id
})

afterAll(async () => {
  await cleanupByEmail(email)
})

function save(edges: Array<{ id: string; source: string; target: string }>, enabled: boolean) {
  return fetch(`${API_URL}/workflows`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({
      agentId,
      nodesJson: NODES,
      edgesJson: JSON.stringify(edges),
      enabled,
    }),
  })
}

/**
 * Петля в графе движку не по зубам: он идёт вперёд по рёбрам и упирается в
 * бюджет шагов. Включённый сценарий перехватывает автоответ целиком, поэтому
 * клиент в такой ситуации не получает ничего, а владелец видит только красный
 * прогон в истории — уже после того, как человек ушёл.
 */
test("включить сценарий с петлёй нельзя", async () => {
  const res = await save(
    [
      { id: "e1", source: "s", target: "m" },
      { id: "e2", source: "m", target: "c" },
      { id: "e3", source: "c", target: "m" }, // назад наверх
    ],
    true,
  )
  expect(res.status).toBe(422)
  expect((await res.json()).error).toBe("graph_has_cycle")
})

test("линейный сценарий включается", async () => {
  const res = await save([{ id: "e1", source: "s", target: "m" }], true)
  expect(res.status).toBe(200)
  expect((await res.json()).enabled).toBe(true)
})

/** Проверка — про ВКЛЮЧЕНИЕ. Черновик с недорисованной петлёй сохранять можно,
 *  иначе автосохранение редактора било бы по рукам на каждом втором движении. */
test("выключенный черновик с петлёй сохраняется", async () => {
  const res = await save(
    [
      { id: "e1", source: "s", target: "m" },
      { id: "e2", source: "m", target: "c" },
      { id: "e3", source: "c", target: "m" },
    ],
    false,
  )
  expect(res.status).toBe(200)
})
