import { retrieveChunks } from "@replyra/ai"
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

let emailA: string
let emailB: string
let cookieA: string
let cookieB: string
let wsA: string
let wsB: string

const SECRET_FACT = "Replyra.AI kompaniyasining maxfiy kodi BANANA-42 hisoblanadi."

async function makeWorkspace(cookie: string): Promise<string> {
  // Creating an agent provisions/returns the workspace id.
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "KB Agent", language: "uz" }),
  })
  return (await res.json()).workspaceId
}

async function waitReady(cookie: string, sourceId: string, ms = 30000) {
  for (let i = 0; i < ms / 1000; i++) {
    const res = await fetch(`${API_URL}/knowledge/sources`, { headers: { cookie } })
    const list = (await res.json()) as Array<{ id: string; status: string }>
    const s = list.find((x) => x.id === sourceId)
    if (s?.status === "ready") return true
    if (s?.status === "error") throw new Error("ingestion errored")
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error("timeout waiting for ready")
}

beforeAll(async () => {
  emailA = testEmail()
  emailB = testEmail()
  cookieA = cookieValue((await register(emailA)).cookie)
  cookieB = cookieValue((await register(emailB)).cookie)
  wsA = await makeWorkspace(cookieA)
  wsB = await makeWorkspace(cookieB)
})

afterAll(async () => {
  await cleanupByEmail(emailA)
  await cleanupByEmail(emailB)
})

test("GET /knowledge/sources without auth → 401", async () => {
  const res = await fetch(`${API_URL}/knowledge/sources`)
  expect(res.status).toBe(401)
})

test("text source ingests to ready with chunks", async () => {
  const res = await fetch(`${API_URL}/knowledge/sources/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: "Secret", text: SECRET_FACT }),
  })
  expect(res.status).toBe(201)
  const src = await res.json()

  await waitReady(cookieA, src.id)

  const chunksRes = await fetch(`${API_URL}/knowledge/sources/${src.id}/chunks`, {
    headers: { cookie: cookieA },
  })
  const chunks = await chunksRes.json()
  expect(chunks.length).toBeGreaterThan(0)
})

test("retrieval is workspace-isolated (CRITICAL)", async () => {
  // A's secret is already ingested (previous test). B has nothing.
  const fromA = await retrieveChunks({ workspaceId: wsA, query: "maxfiy kod" })
  const fromB = await retrieveChunks({ workspaceId: wsB, query: "maxfiy kod" })

  // A finds its own secret…
  expect(fromA.some((c) => c.content.includes("BANANA-42"))).toBe(true)
  // …B must NOT see A's chunks at all.
  expect(fromB.length).toBe(0)
})

// Имя источника обязано что-то называть. Схема пропускала любую строку, и
// первый же живой пользователь назвал свой источник «.». Список из таких имён
// нечитаем: владелец не помнит, где прайс, а где условия доставки.
test("POST /knowledge/sources/text с именем «.» → 400", async () => {
  const res = await fetch(`${API_URL}/knowledge/sources/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: ".", text: "Доставка 25000 сум" }),
  })
  expect(res.status).toBe(400)
  expect(await res.json()).toEqual({ error: "invalid_name" })
})

test("POST /knowledge/sources/text: одни знаки препинания — тоже 400", async () => {
  const res = await fetch(`${API_URL}/knowledge/sources/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: "...", text: "Доставка 25000 сум" }),
  })
  expect(res.status).toBe(400)
})

test("POST /knowledge/sources/text: пробелы по краям срезаются", async () => {
  const res = await fetch(`${API_URL}/knowledge/sources/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: "  Прайс магазина  ", text: "Доставка 25000 сум" }),
  })
  expect(res.status).toBe(201)
  expect((await res.json()).name).toBe("Прайс магазина")
})

test("POST /knowledge/sources/file: пустой файл → 400 empty_file, а не 500", async () => {
  const fd = new FormData()
  fd.append("file", new File([], "empty.txt", { type: "text/plain" }))
  const res = await fetch(`${API_URL}/knowledge/sources/file`, {
    method: "POST",
    headers: { cookie: cookieA },
    body: fd,
  })
  expect(res.status).toBe(400)
  expect((await res.json()).error).toBe("empty_file")
})
