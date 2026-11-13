import { saveOrder } from "@replyra/ai"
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
 * Заказы: агент сохраняет их из чата, владелец видит в кабинете и ведёт по
 * статусам. Здесь — сохранение (как это делает инструмент агента) и кабинет.
 */
let ownerEmail: string
let ownerCookie: string
let strangerEmail: string
let strangerCookie: string
let workspaceId: string
let conversationId: string

const json = (cookie: string) => ({ "Content-Type": "application/json", cookie })
const list = async (cookie: string) =>
  (await (await fetch(`${API_URL}/orders`, { headers: { cookie } })).json()) as Array<{
    id: string
    items: string
    status: string
    phone: string | null
  }>
const patch = (cookie: string, id: string, body: unknown) =>
  fetch(`${API_URL}/orders/${id}`, {
    method: "PATCH",
    headers: json(cookie),
    body: JSON.stringify(body),
  })

const draft = (items: string) => ({
  workspaceId,
  conversationId,
  channel: "telegram",
  items,
  phone: "+998 90 123 45 67",
  customerName: "Aziza",
  address: "Чиланзар, 12",
  comment: null,
})

beforeAll(async () => {
  ownerEmail = testEmail()
  ownerCookie = cookieValue((await register(ownerEmail)).cookie)
  strangerEmail = testEmail()
  strangerCookie = cookieValue((await register(strangerEmail)).cookie)

  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: json(ownerCookie),
    body: JSON.stringify({ name: "Order Agent", language: "ru" }),
  })
  const agent = (await res.json()) as { id: string; workspaceId: string }
  workspaceId = agent.workspaceId
  const [conv] = await db
    .insert(schema.conversations)
    .values({ workspaceId, agentId: agent.id, channel: "telegram", externalChatId: "900800700" })
    .returning()
  conversationId = conv.id
})

afterAll(async () => {
  await db.delete(schema.orders).where(eq(schema.orders.workspaceId, workspaceId))
  await cleanupByEmail(ownerEmail)
  await cleanupByEmail(strangerEmail)
})

test("пока заказов нет — пустой список, а не ошибка", async () => {
  expect(await list(ownerCookie)).toEqual([])
})

test("сохранённый агентом заказ виден владельцу, новые — сверху", async () => {
  const first = await saveOrder(draft("1 шарф"))
  const second = await saveOrder(draft("2 платья икат, размер M"))
  expect(first.duplicate).toBe(false)
  expect(second.duplicate).toBe(false)

  const orders = await list(ownerCookie)
  expect(orders.map((o) => o.items)).toEqual(["2 платья икат, размер M", "1 шарф"])
  expect(orders[0]?.status).toBe("new")
  expect(orders[0]?.phone).toBe("+998 90 123 45 67")
})

test("тот же заказ в том же диалоге второй записью не становится", async () => {
  // При сбое ответ пересоздаётся целиком, и модель зовёт инструмент снова.
  const again = await saveOrder(draft("1 шарф"))
  expect(again.duplicate).toBe(true)
  expect((await list(ownerCookie)).filter((o) => o.items === "1 шарф")).toHaveLength(1)
})

test("владелец ведёт заказ по статусам", async () => {
  const [order] = await list(ownerCookie)
  expect((await patch(ownerCookie, order.id, { status: "confirmed" })).status).toBe(200)
  expect((await list(ownerCookie)).find((o) => o.id === order.id)?.status).toBe("confirmed")
  expect((await patch(ownerCookie, order.id, { status: "done" })).status).toBe(200)
})

test("выдуманный статус не принимается", async () => {
  const [order] = await list(ownerCookie)
  expect((await patch(ownerCookie, order.id, { status: "украден" })).status).toBe(422)
  expect((await list(ownerCookie)).find((o) => o.id === order.id)?.status).toBe("done")
})

test("чужие заказы не видны и не меняются", async () => {
  expect(await list(strangerCookie)).toEqual([])
  const [order] = await list(ownerCookie)
  expect((await patch(strangerCookie, order.id, { status: "cancelled" })).status).toBe(404)
  expect((await list(ownerCookie)).find((o) => o.id === order.id)?.status).toBe("done")
})

test("без входа заказов не видно", async () => {
  expect((await fetch(`${API_URL}/orders`)).status).toBe(401)
})
