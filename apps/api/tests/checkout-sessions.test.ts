import { db, schema } from "@replyra/db"
import { and, eq } from "drizzle-orm"
import {
  consumeCheckoutSession,
  createCheckoutSession,
  findPendingCheckoutSession,
} from "../src/services/billing"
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

let email: string
let cookie: string
let wsId: string

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Checkout Agent", language: "uz" }),
  })
  wsId = (await res.json()).workspaceId
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("createCheckoutSession stores a pending session with the plan amount in tiyin", async () => {
  const session = await createCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "click",
    periodMonths: 1,
  })
  expect(session.status).toBe("pending")
  expect(session.planId).toBe("pro")
  expect(session.provider).toBe("click")
  expect(session.amount).toBe(79_000_000) // 790 000 UZS × 1 month in tiyin
  expect(session.periodMonths).toBe(1)
  expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now())
})

test("createCheckoutSession applies the annual discount to the period total", async () => {
  const session = await createCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "payme",
    periodMonths: 12,
  })
  // 790 000 × 12 × 0.8 = 7 584 000 UZS → 758 400 000 tiyin
  expect(session.amount).toBe(758_400_000)
  expect(session.periodMonths).toBe(12)
  // Consume it so it doesn't linger as a pending session and skew the
  // pending-count assertion in the "POST /billing/checkout" test below.
  await consumeCheckoutSession(session.id)
})

test("findPendingCheckoutSession finds pending sessions; consume hides them", async () => {
  const found = await findPendingCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "click",
  })
  expect(found).not.toBeNull()
  if (!found) throw new Error("unreachable: asserted above")

  const consumed = await consumeCheckoutSession(found.id)
  expect(consumed?.status).toBe("consumed")

  const after = await findPendingCheckoutSession({
    workspaceId: wsId,
    planId: "pro",
    provider: "click",
  })
  expect(after).toBeNull()
})

test("expired sessions are not returned", async () => {
  await db.insert(schema.checkoutSessions).values({
    workspaceId: wsId,
    planId: "business",
    provider: "payme",
    amount: 249_000_000,
    status: "pending",
    expiresAt: new Date(Date.now() - 1000),
  })
  const found = await findPendingCheckoutSession({
    workspaceId: wsId,
    planId: "business",
    provider: "payme",
  })
  expect(found).toBeNull()
})

test("POST /billing/checkout persists a pending checkout session", async () => {
  const res = await fetch(`${API_URL}/billing/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ planId: "pro", provider: "payme" }),
  })
  expect(res.status).toBe(200)
  const out = await res.json()
  // Payme hosted checkout encodes params (m;ac.*;a;c) as base64 in the PATH.
  const payload = Buffer.from(new URL(out.checkoutUrl).pathname.slice(1), "base64").toString("utf8")
  expect(payload).toContain(`ac.workspace=${wsId}`)

  const sessions = await db
    .select()
    .from(schema.checkoutSessions)
    .where(
      and(
        eq(schema.checkoutSessions.workspaceId, wsId),
        eq(schema.checkoutSessions.planId, "pro"),
        eq(schema.checkoutSessions.provider, "payme"),
        eq(schema.checkoutSessions.status, "pending"),
      ),
    )
  expect(sessions.length).toBe(1)
})
