import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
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
 * Переписка в виджете переживает F5 и переход по страницам сайта.
 *
 * Раньше после каждой загрузки страницы окно показывало одно приветствие, а
 * сервер продолжал тот же диалог (sessionId лежит в localStorage посетителя):
 * бот помнил разговор, человек его уже не видел. Здесь сообщения кладутся в
 * базу напрямую — модель для проверки не нужна.
 */

type Owner = {
  email: string
  cookie: string
  userId: string
  workspaceId: string
  agentId: string
  widgetId: string
  publicKey: string
}

const ORIGIN_A = "https://shop-baraka.uz"
const ORIGIN_B = "https://kafe-navruz.uz"
const SID = `wtest${Date.now().toString(36)}`

let a: Owner
let b: Owner

async function owner(origin: string, language: string): Promise<Owner> {
  const email = testEmail()
  const reg = await register(email)
  const cookie = cookieValue(reg.cookie)
  const agent = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ name: "Виджет", language }),
  }).then((r) => r.json())
  const widget = await fetch(`${API_URL}/widgets`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ agentId: agent.id, allowedOrigins: new URL(origin).host }),
  }).then((r) => r.json())
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  const [ws] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, u.id))
  return {
    email,
    cookie,
    userId: u.id,
    workspaceId: ws.id,
    agentId: agent.id,
    widgetId: widget.id,
    publicKey: widget.publicKey,
  }
}

/** Диалог посетителя с виджетом владельца — ровно такой, какой создаёт POST /message. */
async function seedConversation(o: Owner, sid: string, turns: [string, string][]) {
  const [conv] = await db
    .insert(schema.conversations)
    .values({
      workspaceId: o.workspaceId,
      agentId: o.agentId,
      channel: "widget",
      externalChatId: sid,
    })
    .returning()
  const start = Date.now() - turns.length * 1000
  await db.insert(schema.messages).values(
    turns.map(([role, text], i) => ({
      conversationId: conv.id,
      role,
      partsJson: JSON.stringify([{ type: "text", text }]),
      createdAt: new Date(start + i * 1000),
    })),
  )
  return conv.id
}

const history = (o: Owner, sid: string, origin: string) =>
  fetch(`${API_URL}/widget/${o.publicKey}/history?sessionId=${encodeURIComponent(sid)}`, {
    headers: { origin },
  })

beforeAll(async () => {
  a = await owner(ORIGIN_A, "ru")
  b = await owner(ORIGIN_B, "uz")
  await seedConversation(a, SID, [
    ["user", "Сколько стоит кепка?"],
    ["assistant", "Кепка стоит 120 000 сум."],
    // Пустые части (служебные записи) посетителю не показываем.
    ["assistant", ""],
    ["user", "А доставка?"],
    ["assistant", "По Ташкенту — бесплатно."],
  ])
})

afterAll(async () => {
  await cleanupByEmail(a.email)
  await cleanupByEmail(b.email)
})

test("виджет отдаёт посетителю его переписку в хронологическом порядке", async () => {
  const res = await history(a, SID, ORIGIN_A)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({
    messages: [
      { role: "user", text: "Сколько стоит кепка?" },
      { role: "assistant", text: "Кепка стоит 120 000 сум." },
      { role: "user", text: "А доставка?" },
      { role: "assistant", text: "По Ташкенту — бесплатно." },
    ],
  })
})

test("чужой сайт переписку не получает", async () => {
  const res = await history(a, SID, "https://evil.example.com")
  expect(res.status).toBe(403)
})

test("тот же sessionId у виджета другого владельца — пусто, а не чужая переписка", async () => {
  // Ключ сессии общий для всех виджетов одного сайта (localStorage), так что
  // диалог обязан искаться по агенту и воркспейсу этого виджета.
  const res = await history(b, SID, ORIGIN_B)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ messages: [] })
})

test("незнакомый sessionId — пустая переписка; без sessionId — ошибка запроса", async () => {
  const res = await history(a, `${SID}-nobody`, ORIGIN_A)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ messages: [] })

  const bad = await fetch(`${API_URL}/widget/${a.publicKey}/history`, {
    headers: { origin: ORIGIN_A },
  })
  expect(bad.status).toBe(422)
})

test("длинный разговор — последние 30 реплик, а не первые", async () => {
  const sid = `${SID}-long`
  await seedConversation(
    a,
    sid,
    Array.from({ length: 36 }, (_, i) => [i % 2 === 0 ? "user" : "assistant", `реплика ${i + 1}`]),
  )
  const { messages } = await history(a, sid, ORIGIN_A).then((r) => r.json())
  expect(messages).toHaveLength(30)
  expect(messages[0].text).toBe("реплика 7")
  expect(messages.at(-1).text).toBe("реплика 36")
})

test("выключенный виджет переписку не отдаёт", async () => {
  const patch = (status: string) =>
    fetch(`${API_URL}/widgets/${a.widgetId}`, {
      method: "PATCH",
      headers: { cookie: a.cookie, "content-type": "application/json" },
      body: JSON.stringify({ status }),
    })
  expect((await patch("paused")).status).toBe(200)
  expect((await history(a, SID, ORIGIN_A)).status).toBe(404)
  expect((await patch("active")).status).toBe(200)
  expect((await history(a, SID, ORIGIN_A)).status).toBe(200)
})

test("у забаненного владельца виджет молчит и о прошлой переписке", async () => {
  const { banUser, unbanUser } = await import("../src/services/ban")
  await banUser(a.userId, a.userId, "Нарушение оферты")
  try {
    const res = await history(a, SID, ORIGIN_A)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ messages: [] })
  } finally {
    await unbanUser(a.userId)
  }
})

/**
 * Доступность: у окна было пустое имя (axe: aria-dialog-name), кнопки
 * назывались «Chat» и «Close» на любом сайте, у поля ввода не было подписи,
 * а шрифт поля 14px заставлял iOS Safari увеличивать страницу при фокусе.
 */
test("подписи виджета приходят на языке агента вместе с языком окна", async () => {
  const ru = await fetch(`${API_URL}/widget/${a.publicKey}/config`, {
    headers: { origin: ORIGIN_A },
  }).then((r) => r.json())
  expect(ru.lang).toBe("ru")
  expect(ru.labels).toEqual({
    open: "Открыть чат",
    close: "Закрыть чат",
    input: "Сообщение",
    send: "Отправить",
  })

  const uz = await fetch(`${API_URL}/widget/${b.publicKey}/config`, {
    headers: { origin: ORIGIN_B },
  }).then((r) => r.json())
  expect(uz.lang).toBe("uz")
  expect(uz.labels.open).toBe("Chatni ochish")
})

test("скрипт виджета называет окно и кнопки, поле — 16px, переписку восстанавливает", async () => {
  const js = await fetch(`${API_URL}/widget/embed.js`).then((r) => r.text())
  // Зашитых английских подписей в разметке больше нет — только из /config.
  expect(js).not.toContain('aria-label="Chat"')
  expect(js).not.toContain('aria-label="Close"')
  expect(js).toContain('panel.setAttribute("aria-label", cfg.title)')
  expect(js).toContain('aria-expanded="false"')
  expect(js).toContain('role="status"')
  // font:inherit сбрасывает размер, поэтому 16px обязан стоять после него.
  expect(js).toMatch(/\.ft input\{[^}]*font:inherit;font-size:16px/)
  // История запрашивается только у тех, кто уже писал этому виджету.
  expect(js).toContain('"/history?sessionId="')
  expect(js).toContain('"replyra_chat:" + key')
  expect(js).toContain("crypto.getRandomValues")
  // Сгенерированный скрипт обязан оставаться валидным JavaScript.
  expect(() => new Function(js)).not.toThrow()
})
