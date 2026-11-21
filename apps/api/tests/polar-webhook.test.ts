import { createHmac } from "node:crypto"
import { db, schema } from "@replyra/db"
import { and, eq } from "drizzle-orm"
import { createCheckoutSession } from "../src/services/billing"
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
 * Polar webhook: подпись (Standard Webhooks), подтверждение оплаты и возврат.
 *
 * Токен Polar для этих тестов не нужен — вебхук доверяет только подписи и
 * метадате чекаута, которую создаёт наш API (см. services/polar.ts).
 */

// Секрет — ровно в том виде, в каком его показывает дашборд Polar (base64).
const WHIK_SECRET = Buffer.from("test_polar_webhook_secret").toString("base64")

let email: string
let cookie: string
let wsId: string
// Платежи переживают удаление воркспейса (бухучёт), поэтому между прогонами
// остаются записи с прошлых запусков — id заказов делаем уникальными на прогон.
const run = Math.random().toString(36).slice(2, 8)

/** Подписать тело по Standard Webhooks — та же схема, что у Polar/Svix. */
function signWebhook(body: string, id: string, timestamp: string) {
  const mac = createHmac("sha256", Buffer.from(WHIK_SECRET, "base64"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64url")
  return `v1,${mac}`
}

async function postWebhook(payload: unknown, sign = true) {
  const body = JSON.stringify(payload)
  const id = `msg_${Math.random().toString(36).slice(2)}`
  const timestamp = String(Math.floor(Date.now() / 1000))
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "webhook-id": id,
    "webhook-timestamp": timestamp,
  }
  if (sign) headers["webhook-signature"] = signWebhook(body, id, timestamp)
  return fetch(`${API_URL}/billing/polar/webhook`, { method: "POST", headers, body })
}

function orderPayload(orderId: string, workspace: string, plan: string, months: number) {
  return {
    type: "order.paid",
    data: {
      id: orderId,
      total_amount: 6150, // $61.50 in cents
      currency: "usd",
      status: "paid",
      metadata: { workspace_id: workspace, plan_id: plan, period_months: months },
    },
  }
}

beforeAll(async () => {
  process.env.POLAR_WEBHOOK_SECRET = WHIK_SECRET
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Polar Agent", language: "uz" }),
  })
  wsId = (await res.json()).workspaceId
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("webhook rejects unsigned and forged payloads without creating anything", async () => {
  const paymentsBefore = await db.select().from(schema.payments)

  const unsigned = await postWebhook(orderPayload("ord_unsigned", wsId, "pro", 1), false)
  expect(unsigned.status).toBe(401)

  const wrongSecret = await (async () => {
    const body = JSON.stringify(orderPayload("ord_forged", wsId, "pro", 1))
    const id = "msg_forged"
    const timestamp = String(Math.floor(Date.now() / 1000))
    const mac = createHmac("sha256", Buffer.from("other-secret", "base64"))
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64url")
    return fetch(`${API_URL}/billing/polar/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "webhook-id": id,
        "webhook-timestamp": timestamp,
        "webhook-signature": `v1,${mac}`,
      },
      body,
    })
  })()
  expect(wrongSecret.status).toBe(401)

  const paymentsAfter = await db.select().from(schema.payments)
  expect(paymentsAfter.length).toBe(paymentsBefore.length)
})

test("order.paid activates the subscription and consumes the pending session", async () => {
  await createCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "polar",
    periodMonths: 3,
  })

  const res = await postWebhook(orderPayload(`ord_${run}_1`, wsId, "pro", 3))
  expect(res.status).toBe(200)

  const payment = (
    await db
      .select()
      .from(schema.payments)
      .where(
        and(eq(schema.payments.provider, "polar"), eq(schema.payments.externalId, `ord_${run}_1`)),
      )
  )[0]
  expect(payment).toBeDefined()
  expect(payment.status).toBe("performed")
  expect(payment.currency).toBe("USD")
  expect(payment.amount).toBe(6150)

  const sessions = await db
    .select()
    .from(schema.checkoutSessions)
    .where(
      and(
        eq(schema.checkoutSessions.workspaceId, wsId),
        eq(schema.checkoutSessions.provider, "polar"),
      ),
    )
  expect(sessions.every((s) => s.status === "consumed")).toBe(true)

  const sub = (
    await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, wsId))
  )[0]
  expect(sub.plan).toBe("pro")
  // periodEnd ≈ now + 3 months (проверяем с допуском, а не на равенство).
  const expected = new Date()
  expected.setMonth(expected.getMonth() + 3)
  expect(sub.periodEnd?.getTime()).toBeGreaterThan(expected.getTime() - 60_000)

  // Реплей того же order.id — ничего не ломает и не дублирует.
  const replay = await postWebhook(orderPayload(`ord_${run}_1`, wsId, "pro", 3))
  expect(replay.status).toBe(200)
  const payments = await db
    .select()
    .from(schema.payments)
    .where(
      and(eq(schema.payments.provider, "polar"), eq(schema.payments.externalId, `ord_${run}_1`)),
    )
  expect(payments.length).toBe(1)
})

test("refund.created cancels the payment and revokes the plan", async () => {
  const res = await postWebhook({
    type: "refund.created",
    data: { id: `rfnd_${run}`, order_id: `ord_${run}_1` },
  })
  expect(res.status).toBe(200)

  const payment = (
    await db
      .select()
      .from(schema.payments)
      .where(
        and(eq(schema.payments.provider, "polar"), eq(schema.payments.externalId, `ord_${run}_1`)),
      )
  )[0]
  expect(payment.status).toBe("cancelled")

  const sub = (
    await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, wsId))
  )[0]
  expect(sub.plan).toBe("free")
})

test("order.paid with unusable metadata is accepted but does nothing", async () => {
  const paymentsBefore = await db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.provider, "polar"))
  const res = await postWebhook(orderPayload("ord_bad_meta", wsId, "not_a_plan", 1))
  expect(res.status).toBe(200)
  const paymentsAfter = await db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.provider, "polar"))
  expect(paymentsAfter.length).toBe(paymentsBefore.length)
})
