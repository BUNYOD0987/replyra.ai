import { afterAll, beforeAll, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { pctDelta } from "../src/services/metrics"
import { API_URL, cleanupByEmail, cookieValue, register, testEmail } from "./helpers"

let email: string
let cookie: string
const extraEmails: string[] = []

beforeAll(async () => {
  email = testEmail()
  const reg = await register(email)
  cookie = cookieValue(reg.cookie)
})

afterAll(async () => {
  await cleanupByEmail(email)
  for (const e of extraEmails) await cleanupByEmail(e)
})

/** Отдельный воркспейс с агентом: у обзора кэш на воркспейс, общий мешал бы. */
async function workspaceWithAgent(): Promise<{
  cookie: string
  workspaceId: string
  agentId: string
}> {
  const e = testEmail()
  extraEmails.push(e)
  const c = cookieValue((await register(e)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: c },
    body: JSON.stringify({ name: "Metrics Agent", language: "ru" }),
  })
  const agent = (await res.json()) as { id: string; workspaceId: string }
  return { cookie: c, workspaceId: agent.workspaceId, agentId: agent.id }
}

async function overview(c: string) {
  const res = await fetch(`${API_URL}/metrics/overview`, { headers: { cookie: c } })
  expect(res.status).toBe(200)
  return res.json()
}

test("pctDelta computes rounded percent change", () => {
  expect(pctDelta(120, 100)).toBe(20)
  expect(pctDelta(80, 100)).toBe(-20)
})

/**
 * previous = 0 → null, а не 0.
 *
 * Раньше возвращался ноль, и первая неделя работы бота — рост с нуля до сотни
 * диалогов — подписывалась в кабинете «+0% · Без изменений за период». Ровно
 * тот момент, когда владельцу важнее всего увидеть результат. null означает
 * «сравнивать не с чем», и интерфейс показывает «Первые данные».
 */
test("pctDelta возвращает null, когда сравнивать не с чем", () => {
  expect(pctDelta(50, 0)).toBe(null)
})

test("GET /metrics/overview requires auth", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`)
  expect(res.status).toBe(401)
})

test("GET /metrics/overview returns the overview shape for a fresh workspace", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`, {
    headers: { cookie },
  })
  expect(res.status).toBe(200)
  const data = await res.json()
  expect(data.kpis.chats).toBe(0)
  expect(data.kpis.activeAgents).toBe(0)
  expect(data.kpis.contacts).toBe(0)
  expect(Array.isArray(data.trend)).toBe(true)
  expect(data.trend.length).toBe(30)
  expect(Array.isArray(data.activity)).toBe(true)
})

test("GET /metrics/overview includes channels and recentConversations", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`, {
    headers: { cookie },
  })
  expect(res.status).toBe(200)
  const data = await res.json()
  expect(Array.isArray(data.channels)).toBe(true)
  expect(Array.isArray(data.recentConversations)).toBe(true)
  expect(data.trend.length).toBe(30)
})

test("GET /metrics/trend returns zero-filled series for requested window", async () => {
  const res = await fetch(`${API_URL}/metrics/trend?days=7`, {
    headers: { cookie },
  })
  expect(res.status).toBe(200)
  const data = await res.json()
  expect(data.trend.length).toBe(7)
})

test("GET /metrics/trend clamps invalid days to 30", async () => {
  const res = await fetch(`${API_URL}/metrics/trend?days=9999`, {
    headers: { cookie },
  })
  expect(res.status).toBe(200)
  const data = await res.json()
  expect(data.trend.length).toBe(30)
})

test("GET /metrics/trend requires auth", async () => {
  const res = await fetch(`${API_URL}/metrics/trend`)
  expect(res.status).toBe(401)
})

/**
 * Окно на аналитике должно быть одно на всю страницу.
 *
 * Переключатель 7/30/90 менял только серию графика, а «Контакты» приходили из
 * overview за 7 дней, «Скорость ответа» — за 14, каналы — за 30. Выбрав
 * «90 дней», владелец сравнивал квартальный тренд с недельными контактами.
 */
test("GET /metrics/trend отдаёт всё окно, а не только серию", async () => {
  const res = await fetch(`${API_URL}/metrics/trend?days=90`, {
    headers: { cookie },
  })
  expect(res.status).toBe(200)
  const data = await res.json()
  expect(data.trend.length).toBe(90)
  expect(typeof data.contacts).toBe("number")
  expect(Array.isArray(data.channels)).toBe(true)
  expect("avgLatencySec" in data).toBe(true)
})

/**
 * Песочница — проверки владельца, а не клиенты. Один посетитель виджета плюс
 * вопрос в песочнице давали «Чаты: 2» и строку «Песочница» в разбивке по
 * каналам. Шаг чек-листа «спросите свою цену» при этом должен закрываться —
 * для него песочница отдаётся отдельно, в setup.tested.
 */
test("песочница не считается в чатах, тренде и каналах, но закрывает шаг «спросили»", async () => {
  const own = testEmail()
  const ownCookie = cookieValue((await register(own)).cookie)
  try {
    const agentRes = await fetch(`${API_URL}/agents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: ownCookie },
      body: JSON.stringify({ name: "Metrics Agent", language: "ru" }),
    })
    const agent = (await agentRes.json()) as { id: string; workspaceId: string }
    await db.insert(schema.conversations).values([
      { workspaceId: agent.workspaceId, agentId: agent.id, channel: "web" },
      {
        workspaceId: agent.workspaceId,
        agentId: agent.id,
        channel: "widget",
        externalChatId: "visitor-1",
      },
    ])

    const overview = await (
      await fetch(`${API_URL}/metrics/overview`, { headers: { cookie: ownCookie } })
    ).json()
    expect(overview.kpis.chats).toBe(1)
    expect(overview.setup.tested).toBe(1)
    expect(overview.channels).toEqual([{ channel: "widget", count: 1 }])
    expect(overview.trend.reduce((s: number, p: { count: number }) => s + p.count, 0)).toBe(1)

    const trend = await (
      await fetch(`${API_URL}/metrics/trend?days=7`, { headers: { cookie: ownCookie } })
    ).json()
    expect(trend.channels).toEqual([{ channel: "widget", count: 1 }])
    expect(trend.trend.reduce((s: number, p: { count: number }) => s + p.count, 0)).toBe(1)
  } finally {
    await cleanupByEmail(own)
  }
})

/**
 * Шаг чек-листа «Спросите свою цену» отмечается по первому вопросу в песочнице
 * (setup.tested > 0). Обзор кэшируется на 30 секунд только у настроенного
 * воркспейса, но «настроенным» считался любой с агентом, прайсом и каналом —
 * диалоги не учитывались. Владелец спрашивал в песочнице, возвращался на
 * панель и полминуты видел шаг невыполненным: из кэша приходил chats = 0.
 */
test("первый вопрос в песочнице виден в обзоре сразу, даже когда агент, прайс и канал уже есть", async () => {
  const ws = await workspaceWithAgent()
  await db.insert(schema.knowledgeSources).values({
    workspaceId: ws.workspaceId,
    type: "text",
    name: "Прайс",
    status: "ready",
  })
  await db.insert(schema.widgets).values({
    workspaceId: ws.workspaceId,
    agentId: ws.agentId,
    publicKey: `wk_test_${crypto.randomUUID()}`,
  })

  const before = await overview(ws.cookie)
  expect(before.setup.agents).toBeGreaterThan(0)
  expect(before.setup.knowledge).toBeGreaterThan(0)
  expect(before.setup.channels).toBeGreaterThan(0)
  expect(before.setup.tested).toBe(0)

  // Вопрос в песочнице пишется в те же conversations, что и диалоги клиентов.
  await db.insert(schema.conversations).values({
    workspaceId: ws.workspaceId,
    agentId: ws.agentId,
    channel: "web",
  })

  const after = await overview(ws.cookie)
  expect(after.setup.tested).toBe(1)
})

/**
 * Лента «Недавняя активность» писала «Загружен документ «broken.pdf»» про
 * источник, который не разобрался (status = error): владелец читал это как
 * «прайс на месте», хотя агент его не видит. Такой источник помечается failed.
 */
test("упавший источник знаний в ленте помечен failed, готовый — нет", async () => {
  const ws = await workspaceWithAgent()
  await db.insert(schema.knowledgeSources).values([
    { workspaceId: ws.workspaceId, type: "file", name: "broken.pdf", status: "error" },
    { workspaceId: ws.workspaceId, type: "text", name: "price.txt", status: "ready" },
  ])

  const data = await overview(ws.cookie)
  const docs = (data.activity as { type: string; label: string; failed?: boolean }[]).filter(
    (a) => a.type === "docUploaded",
  )
  expect(docs.find((d) => d.label === "broken.pdf")?.failed).toBe(true)
  expect(docs.find((d) => d.label === "price.txt")?.failed).toBeUndefined()
})

/**
 * Полоска шагов мастера запуска читает /metrics/setup на каждой своей
 * странице: что уже сделано и к какому агенту вести «проверку».
 */
test("GET /metrics/setup: пустой воркспейс — нули, после создания агента — его id", async () => {
  const own = testEmail()
  const ownCookie = cookieValue((await register(own)).cookie)
  try {
    const empty = await (
      await fetch(`${API_URL}/metrics/setup`, { headers: { cookie: ownCookie } })
    ).json()
    expect(empty).toEqual({ agents: 0, knowledge: 0, channels: 0, tested: 0, agentId: null })

    const agent = (await (
      await fetch(`${API_URL}/agents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: ownCookie },
        body: JSON.stringify({ name: "Setup Agent", language: "ru" }),
      })
    ).json()) as { id: string; workspaceId: string }
    await db
      .insert(schema.conversations)
      .values({ workspaceId: agent.workspaceId, agentId: agent.id, channel: "web" })

    const after = await (
      await fetch(`${API_URL}/metrics/setup`, { headers: { cookie: ownCookie } })
    ).json()
    expect(after).toEqual({ agents: 1, knowledge: 0, channels: 0, tested: 1, agentId: agent.id })
  } finally {
    await cleanupByEmail(own)
  }
})

test("GET /metrics/setup без входа — 401", async () => {
  expect((await fetch(`${API_URL}/metrics/setup`)).status).toBe(401)
})

/**
 * «Настроить в чате с ИИ» сохраняет сведения о компании источником базы
 * знаний. Это не прайс: с ним одним шаг «Загрузите прайс» остаётся открытым.
 */
test("источник «О компании» из интервью не закрывает шаг «прайс», обычный — закрывает", async () => {
  const own = testEmail()
  const ownCookie = cookieValue((await register(own)).cookie)
  const setup = async () =>
    (await (
      await fetch(`${API_URL}/metrics/setup`, { headers: { cookie: ownCookie } })
    ).json()) as {
      knowledge: number
    }
  try {
    const agent = (await (
      await fetch(`${API_URL}/agents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: ownCookie },
        body: JSON.stringify({ name: "About Agent", language: "ru" }),
      })
    ).json()) as { workspaceId: string }

    const created = await fetch(`${API_URL}/knowledge/sources/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: ownCookie },
      body: JSON.stringify({ name: "О компании «Bolajon»", text: "Ташкент", kind: "about" }),
    })
    expect(created.status).toBe(201)
    const about = (await created.json()) as { id: string; metaJson: string }
    expect(JSON.parse(about.metaJson)).toEqual({ text: "Ташкент", kind: "about" })
    // Готовность выставляем сами: тест про счётчик, а не про воркер.
    await db
      .update(schema.knowledgeSources)
      .set({ status: "ready" })
      .where(eq(schema.knowledgeSources.id, about.id))
    expect((await setup()).knowledge).toBe(0)

    await db.insert(schema.knowledgeSources).values({
      workspaceId: agent.workspaceId,
      type: "text",
      name: "Прайс",
      status: "ready",
      // Слова «kind: about» в самом тексте прайса меткой не считаются.
      metaJson: JSON.stringify({ text: 'в файле написано "kind":"about"' }),
    })
    expect((await setup()).knowledge).toBe(1)
  } finally {
    await cleanupByEmail(own)
  }
})

test("чужое значение kind у текстового источника не проходит схему", async () => {
  const res = await fetch(`${API_URL}/knowledge/sources/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Прайс", text: "x", kind: "price" }),
  })
  expect(res.status).toBe(422)
})
