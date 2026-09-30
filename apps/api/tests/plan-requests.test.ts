import { db, schema } from "@replyra/db"
import { getPlan, periodPriceUZS } from "@replyra/shared"
import { and, count, eq, inArray, like, sql } from "drizzle-orm"
import { deleteUserAccount } from "../src/services/account"
import { activatePlanRequest, cancelPlanRequest } from "../src/services/sales"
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
 * Заявка на тариф — покупка, пока онлайн-оплата отложена. Раньше путь шёл в
 * шесть шагов и два чата, и владелец не узнавал о покупателе. Проверяем:
 * заявка знает аккаунт и сумму, не плодит дубли, закрыта от чужих, а
 * активация включает тариф там, где его видит клиент, — в подписке.
 */

let email: string
let cookie: string
/** Первая заявка набора (Lite, 3 месяца) — ждёт, пока её не отменят. */
let firstId: string

const post = (path: string, body: unknown, c = cookie) =>
  fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: c },
    body: JSON.stringify(body),
  })

/** Сколько заявок у воркспейса, которому принадлежит заявка `id`. */
async function requestsInWorkspaceOf(id: string): Promise<number> {
  const [req] = await db
    .select({ workspaceId: schema.planRequests.workspaceId })
    .from(schema.planRequests)
    .where(eq(schema.planRequests.id, id))
  if (!req.workspaceId) return 0
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.planRequests)
    .where(eq(schema.planRequests.workspaceId, req.workspaceId))
  return n
}

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
})

/** Включённые заявки переживают удаление аккаунта — тестовые убираем сами. */
const doneIds: string[] = []

afterAll(async () => {
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
  if (u) await db.delete(schema.planRequests).where(eq(schema.planRequests.userId, u.id))
  if (doneIds.length > 0) {
    await db.delete(schema.planRequests).where(inArray(schema.planRequests.id, doneIds))
  }
  await cleanupByEmail(email)
})

test("заявка на Lite за 3 месяца: сумма со скидкой и ссылка на бота-продавца", async () => {
  const res = await post("/billing/requests", { planId: "lite", period: 3 })
  expect(res.status).toBe(201)
  const body = await res.json()
  expect(body.planId).toBe("lite")
  expect(body.periodMonths).toBe(3)
  // Сумма фиксируется в момент заявки — та, что клиент видел на экране.
  const lite = getPlan("lite")
  if (!lite) throw new Error("тариф lite пропал из PLANS")
  expect(body.amountUzs).toBe(periodPriceUZS(lite, 3))
  expect(body.telegramUrl).toBe(`https://t.me/replyra_bot?start=req_${body.id}`)
  firstId = body.id
  // Параметр /start в Telegram — только [A-Za-z0-9_-] и не длиннее 64.
  const payload = new URL(body.telegramUrl).searchParams.get("start") ?? ""
  expect(payload).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
})

test("повторный клик возвращает ту же заявку, а не дубль", async () => {
  const res = await post("/billing/requests", { planId: "lite", period: 3 })
  expect(res.status).toBe(200)
  expect((await res.json()).id).toBe(firstId)
})

/**
 * QA: после перезагрузки страница тарифов заявку не показывала, кнопка снова
 * была активна, и за 25 секунд в plan_requests легли две строки. Пока заявка
 * ждёт, вторая на другой тариф или период не принимается, а страница может
 * узнать об ожидающей заявке при загрузке.
 */
test("пока заявка ждёт, вторую на другой тариф не принять — 409 с той, что ждёт", async () => {
  const res = await post("/billing/requests", { planId: "pro", period: 1 })
  expect(res.status).toBe(409)
  const body = await res.json()
  expect(body.error).toBe("request_pending")
  expect(body.request.id).toBe(firstId)
  expect(body.request.planId).toBe("lite")

  const pending = await (
    await fetch(`${API_URL}/billing/requests/pending`, { headers: { cookie } })
  ).json()
  expect(pending.request.id).toBe(firstId)
  expect(pending.request.periodMonths).toBe(3)

  expect(await requestsInWorkspaceOf(firstId)).toBe(1)
})

test("одновременные заявки от одного воркспейса не плодят строк", async () => {
  const other = testEmail()
  const c = cookieValue((await register(other)).cookie)
  try {
    const results = await Promise.all(
      [1, 3, 12, 1].map((period) => post("/billing/requests", { planId: "pro", period }, c)),
    )
    expect(results.filter((r) => r.status === 201).length).toBe(1)
    const created = await (results.find((r) => r.status === 201) as Response).json()
    expect(await requestsInWorkspaceOf(created.id)).toBe(1)
  } finally {
    await cleanupByEmail(other)
  }
})

test("Enterprise и бесплатный тариф через заявку не оформляются", async () => {
  for (const planId of ["enterprise", "free", "no-such-plan"]) {
    const res = await post("/billing/requests", { planId, period: 1 })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe("invalid_plan")
  }
})

test("период только из 1/3/12", async () => {
  const res = await post("/billing/requests", { planId: "lite", period: 2 })
  expect(res.status).toBe(400)
  expect((await res.json()).error).toBe("invalid_period")
})

test("без входа заявку не создать", async () => {
  const res = await fetch(`${API_URL}/billing/requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planId: "lite" }),
  })
  expect(res.status).toBe(401)
})

test("обычному пользователю консоль продаж закрыта", async () => {
  const get = (p: string) => fetch(`${API_URL}${p}`, { headers: { cookie } })
  expect((await get("/admin/plan-requests")).status).toBe(403)
  expect((await get("/admin/staff-telegram")).status).toBe(403)
  expect((await post("/admin/staff-telegram/link", {})).status).toBe(403)
  const id = "00000000-0000-0000-0000-000000000000"
  expect((await post(`/admin/plan-requests/${id}/activate`, {})).status).toBe(403)
  expect((await post(`/admin/plan-requests/${id}/cancel`, {})).status).toBe(403)
})

test("активация включает тариф в подписке — там, где его видит клиент", async () => {
  // Сначала убираем ожидающую заявку набора: иначе новую не принять.
  expect((await cancelPlanRequest(firstId, "dev@replyra.test")).ok).toBe(true)
  const req = await (await post("/billing/requests", { planId: "business", period: 12 })).json()
  const res = await activatePlanRequest(req.id, "dev@replyra.test")
  expect(res.ok).toBe(true)

  const sub = await (await fetch(`${API_URL}/billing/subscription`, { headers: { cookie } })).json()
  expect(sub.plan).toBe("business")

  const [row] = await db
    .select()
    .from(schema.planRequests)
    .where(eq(schema.planRequests.id, req.id))
  expect(row.status).toBe("done")
  expect(row.handledBy).toBe("dev@replyra.test")

  // Обработанная заявка больше не «ждёт» — кнопки на странице тарифов снова живые.
  const pending = await (
    await fetch(`${API_URL}/billing/requests/pending`, { headers: { cookie } })
  ).json()
  expect(pending.request).toBeNull()
})

test("обработанную заявку нельзя включить или отменить второй раз", async () => {
  const req = await (await post("/billing/requests", { planId: "lite", period: 12 })).json()
  expect((await cancelPlanRequest(req.id, "dev@replyra.test")).ok).toBe(true)
  expect(await activatePlanRequest(req.id, "dev@replyra.test")).toEqual({
    ok: false,
    error: "already_handled",
  })
  expect(await cancelPlanRequest(req.id, "dev@replyra.test")).toEqual({
    ok: false,
    error: "already_handled",
  })
})

test("параллельные «Включить» по одной заявке: тариф включается один раз", async () => {
  // Раньше было «прочитали статус → включили → пометили»: все запросы видели
  // new, тариф включался по разу на каждый, в журнале столько же записей, а
  // клиенту ушло бы столько же сообщений «тариф включён».
  const req = await (await post("/billing/requests", { planId: "pro", period: 1 })).json()
  // Пул открывает соединения лениво: на «холодном» запросы встают в очередь
  // одного соединения и гонки не видно. Прогреваем, чтобы каждый вызов шёл
  // своим соединением — как параллельные запросы к API.
  await Promise.all(Array.from({ length: 6 }, () => db.execute(sql`select pg_sleep(0.05)`)))
  const results = await Promise.all(
    Array.from({ length: 6 }, () => activatePlanRequest(req.id, "dev@replyra.test")),
  )
  expect(results.filter((r) => r.ok)).toHaveLength(1)
  expect(results.filter((r) => !r.ok && r.error === "already_handled")).toHaveLength(5)

  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.auditLogs)
    .where(
      and(
        eq(schema.auditLogs.action, "plan_request.activate"),
        like(schema.auditLogs.payloadJson, `%${req.id}%`),
      ),
    )
  expect(n).toBe(1)
})

test("несуществующая заявка — not_found, а не падение", async () => {
  const id = "00000000-0000-0000-0000-000000000000"
  expect(await activatePlanRequest(id, "dev@replyra.test")).toEqual({
    ok: false,
    error: "not_found",
  })
})

test("удаление аккаунта: включённая заявка остаётся обезличенной, ожидающая и обращения — стёрты", async () => {
  const buyer = testEmail()
  const buyerCookie = cookieValue((await register(buyer)).cookie)
  const done = await (
    await post("/billing/requests", { planId: "lite", period: 1 }, buyerCookie)
  ).json()
  doneIds.push(done.id)
  expect((await activatePlanRequest(done.id, "dev@replyra.test")).ok).toBe(true)
  await db
    .update(schema.planRequests)
    .set({ customerChatId: "123456", customerLang: "ru" })
    .where(eq(schema.planRequests.id, done.id))
  const pending = await (
    await post("/billing/requests", { planId: "pro", period: 3 }, buyerCookie)
  ).json()
  expect((await post("/support/", { text: "личный вопрос" }, buyerCookie)).status).toBe(200)

  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, buyer))
  await deleteUserAccount(u.id)

  const [kept] = await db
    .select()
    .from(schema.planRequests)
    .where(eq(schema.planRequests.id, done.id))
  // Запись о продаже: тариф, срок и сумма на месте, а кто купил — нет.
  expect(kept.status).toBe("done")
  expect(kept.amountUzs).toBe(done.amountUzs)
  expect(kept.userId).toBeNull()
  expect(kept.workspaceId).toBeNull()
  expect(kept.customerChatId).toBeNull()

  const gone = await db
    .select()
    .from(schema.planRequests)
    .where(eq(schema.planRequests.id, pending.id))
  expect(gone).toHaveLength(0)
  const support = await db
    .select()
    .from(schema.supportMessages)
    .where(eq(schema.supportMessages.email, buyer))
  expect(support).toHaveLength(0)
})
