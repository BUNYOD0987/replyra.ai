import { buildTools, recordGapIfUnanswered } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { and, asc, eq } from "drizzle-orm"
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
 * Сообщение посетителя сайта не теряется, когда бот ответить не может.
 *
 * Раньше пауза агента и исчерпанный лимит отвергали сообщение ДО сохранения:
 * «хочу две футболки, мой телефон …» исчезало, а посетителю обещали ответ
 * менеджера. Теперь сообщение в переписке, диалог у человека («Ждут вас»),
 * а посетителя просят оставить контакт.
 */

const ORIGIN = "https://shop-handoff.uz"
let email: string
let cookie: string
let wsId: string
let agentId: string
let publicKey: string

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const agent = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Handoff Agent", language: "ru" }),
  }).then((r) => r.json())
  agentId = agent.id
  wsId = agent.workspaceId
  const widget = await fetch(`${API_URL}/widgets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ agentId, allowedOrigins: "shop-handoff.uz" }),
  }).then((r) => r.json())
  publicKey = widget.publicKey
})

afterAll(async () => {
  await cleanupByEmail(email)
})

function send(sessionId: string, text: string) {
  return fetch(`${API_URL}/widget/${publicKey}/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ sessionId, text }),
  })
}

async function conversationOf(sessionId: string) {
  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, wsId),
        eq(schema.conversations.externalChatId, sessionId),
      ),
    )
  if (!conv) return null
  const messages = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conv.id))
    .orderBy(asc(schema.messages.createdAt))
  return { conv, messages }
}

function setPaused(paused: boolean) {
  return fetch(`${API_URL}/agents/${agentId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ status: paused ? "paused" : "active" }),
  })
}

test("лимит исчерпан: сообщение сохранено, диалог у человека, заглушка — один раз", async () => {
  const [row] = await db
    .insert(schema.usageEvents)
    .values({ workspaceId: wsId, kind: "message", qty: 100_000 })
    .returning({ id: schema.usageEvents.id })
  try {
    const sid = "qa-quota-session"
    const first = await send(sid, "Хочу две футболки. Мой телефон +998 90 123 45 67")
    expect(first.status).toBe(402)
    expect((await first.json()).error).toBe("quota_exceeded")
    const second = await send(sid, "Алло?")
    expect(second.status).toBe(402)

    const got = await conversationOf(sid)
    expect(got?.conv.status).toBe("handoff")
    const roles = got?.messages.map((m) => m.role)
    // user, заглушка, user — заглушка не повторяется на каждое сообщение.
    expect(roles).toEqual(["user", "assistant", "user"])
    expect(got?.messages[0].partsJson).toContain("+998 90 123 45 67")
  } finally {
    await db.delete(schema.usageEvents).where(eq(schema.usageEvents.id, row.id))
  }
})

test("агент на паузе: сообщение сохранено, после паузы диалог остаётся у человека", async () => {
  expect((await setPaused(true)).status).toBe(200)
  const sid = "qa-paused-session"
  try {
    const res = await send(sid, "Здравствуйте! Есть доставка в Самарканд?")
    expect(res.status).toBe(409)
    const got = await conversationOf(sid)
    expect(got?.conv.status).toBe("handoff")
    expect(got?.messages.map((m) => m.role)).toEqual(["user", "assistant"])
  } finally {
    await setPaused(false)
  }
  // Посетителю сказали «передано менеджеру» — бот не перебивает человека и
  // после снятия паузы, а сообщение всё равно пишется.
  const again = await send(sid, "Мой номер +998 91 000 00 00")
  expect(again.status).toBe(202)
  const got = await conversationOf(sid)
  expect(got?.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"])
})

test("диалог у человека попадает в «Ждут вас», пока человек не ответил", async () => {
  const list = await fetch(`${API_URL}/conversations`, { headers: { cookie } }).then((r) =>
    r.json(),
  )
  const paused = list.find(
    (c: { status: string; lastMessage: string }) =>
      c.status === "handoff" && c.lastMessage.includes("+998 91"),
  )
  expect(paused).toBeTruthy()
  expect(paused.lastOperator).toBe(false)
})

test("тексты отказов виджета просят контакт и различают суточный лимит", async () => {
  const cfg = await fetch(`${API_URL}/widget/${publicKey}/config`, {
    headers: { origin: ORIGIN },
  }).then((r) => r.json())
  expect(cfg.errors.quota).toContain("Telegram")
  expect(cfg.errors.paused).toContain("Telegram")
  // Ответить в чат на сайте менеджер не может — «он скоро ответит» было ложью.
  expect(cfg.errors.paused).not.toContain("скоро ответит")
  expect(cfg.errors.limit).toContain("завтра")
  const js = await fetch(`${API_URL}/widget/embed.js`).then((r) => r.text())
  expect(js).toContain('"too_many_messages" ? "limit" : "busy"')
})

test("requestHuman отдаёт диалог человеку — и только в своём воркспейсе", async () => {
  const [conv] = await db
    .insert(schema.conversations)
    .values({ workspaceId: wsId, agentId, channel: "widget", externalChatId: "qa-tool-direct" })
    .returning()
  const opts = { toolCallId: "t1", messages: [], context: {} }

  // Чужой воркспейс с тем же id диалога не трогает ничего.
  const foreign = buildTools({
    workspaceId: "someone-else",
    ragEnabled: false,
    conversationId: conv.id,
  })
  await foreign.requestHuman.execute?.({ reason: "x" }, opts)
  const [still] = await db
    .select({ status: schema.conversations.status })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, conv.id))
  expect(still.status).toBe("active")

  const tools = buildTools({
    workspaceId: wsId,
    ragEnabled: false,
    conversationId: conv.id,
    channel: "widget",
  })
  const out = (await tools.requestHuman.execute?.({ reason: "клиент просит менеджера" }, opts)) as {
    handedOver: boolean
    tellCustomer: string
  }
  expect(out.handedOver).toBe(true)
  expect(out.tellCustomer).toContain("phone number")
  const [moved] = await db
    .select({ status: schema.conversations.status })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, conv.id))
  expect(moved.status).toBe("handoff")
})

test("вопрос, на который агент ответил «уточню у коллеги», попадает в пробелы", async () => {
  const question = "Есть ли у вас зимние куртки? Сколько стоят?"
  expect(
    await recordGapIfUnanswered(
      wsId,
      question,
      "Мне нужно уточнить это у коллеги. Передать вопрос менеджеру?",
    ),
  ).toBe(true)
  // Приветствие — не пробел.
  expect(await recordGapIfUnanswered(wsId, "Привет", "Здравствуйте! Чем могу помочь?")).toBe(false)

  const gaps = await fetch(`${API_URL}/knowledge/gaps`, { headers: { cookie } }).then((r) =>
    r.json(),
  )
  const queries = gaps.gaps.map((g: { query: string }) => g.query)
  expect(queries).toContain(question)
  expect(queries).not.toContain("Привет")
})
