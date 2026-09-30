import { createHash } from "node:crypto"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { activateSubscription } from "../src/services/billing"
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

// These MUST match what the running api process reads from apps/api/.env.
const CLICK_SECRET = process.env.CLICK_SECRET_KEY ?? "test_click_secret"
const PAYME_KEY = process.env.PAYME_KEY ?? "test_payme_key"
const PRO_UZS = 790_000
const PRO_TIYIN = PRO_UZS * 100
// Номера транзакций уникальны на прогон: платежи переживают удаление аккаунта
// (сведения об оплатах храним), и повтор с тем же номером нашёл бы прошлый.
const RUN = Date.now()

let email: string
let cookie: string
let wsId: string

async function activeSubPlan(): Promise<string | null> {
  const rows = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, wsId))
  return rows[0]?.plan ?? null
}

beforeAll(async () => {
  email = testEmail()
  cookie = cookieValue((await register(email)).cookie)
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Billing Agent", language: "uz" }),
  })
  wsId = (await res.json()).workspaceId
})

afterAll(async () => {
  // Каскад платежи не уносит (set null — это учёт), тестовые убираем сами.
  await db.delete(schema.payments).where(eq(schema.payments.workspaceId, wsId))
  await cleanupByEmail(email)
})

/* ── Click ─────────────────────────────────────────── */

function clickSign(p: Record<string, string>): string {
  const raw = [
    p.click_trans_id,
    p.service_id,
    CLICK_SECRET,
    p.merchant_trans_id,
    p.amount,
    p.action,
    p.sign_time,
  ].join("")
  return createHash("md5").update(raw).digest("hex")
}

function clickBody(over: Record<string, string> = {}) {
  const base: Record<string, string> = {
    click_trans_id: `CLK-1001-${RUN}`,
    service_id: "test_service",
    merchant_trans_id: `pro:${wsId}`,
    amount: String(PRO_UZS),
    action: "0",
    sign_time: "2026-07-09 10:00:00",
    ...over,
  }
  base.sign_string = clickSign(base)
  return base
}

async function clickPost(path: string, body: Record<string, string>) {
  const res = await fetch(`${API_URL}/billing/click/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return res.json()
}

/** Create a checkout session the way a real user would: via the API. */
async function checkout(provider: "click" | "payme", planId = "pro") {
  const res = await fetch(`${API_URL}/billing/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ planId, provider }),
  })
  expect(res.status).toBe(200)
  return res.json()
}

test("Click: bad signature → error -1", async () => {
  const out = await clickPost("prepare", { ...clickBody(), sign_string: "deadbeef" })
  expect(out.error).toBe(-1)
})

test("Click: prepare without a checkout session → -5 (order not found)", async () => {
  const out = await clickPost("prepare", clickBody({ click_trans_id: `CLK-NOSESS-${Date.now()}` }))
  expect(out.error).toBe(-5)
})

test("Click: prepare with forged workspace id → -5 (no session for that workspace)", async () => {
  const out = await clickPost(
    "prepare",
    clickBody({
      click_trans_id: `CLK-FORGED-${Date.now()}`,
      merchant_trans_id: `pro:${crypto.randomUUID()}`,
    }),
  )
  expect(out.error).toBe(-5)
})

test("Click: prepare → complete activates exactly one subscription; replay is a no-op", async () => {
  await checkout("click")
  const prep = await clickPost("prepare", clickBody())
  expect(prep.error).toBe(0)

  const comp = await clickPost("complete", clickBody({ action: "1", error: "0" }))
  expect(comp.error).toBe(0)
  expect(await activeSubPlan()).toBe("pro")

  // Replay complete — idempotent, still one active "pro" sub.
  const replay = await clickPost("complete", clickBody({ action: "1", error: "0" }))
  expect(replay.error).toBe(0)
  const subs = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, wsId))
  expect(subs.length).toBe(1)
  expect(subs[0].plan).toBe("pro")

  // workspaces.plan is a denormalized cache of subscriptions.plan (source of
  // truth) and must be updated in the same transaction.
  const ws = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, wsId))
  expect(ws[0].plan).toBe("pro")
})

test("Click: prepare with wrong action → -3 (action not found)", async () => {
  const out = await clickPost(
    "prepare",
    clickBody({ click_trans_id: `CLK-ACT-${Date.now()}`, action: "1" }),
  )
  expect(out.error).toBe(-3)
})

test("Click: complete with Click-side error (<0) cancels the payment → -9", async () => {
  await checkout("click")
  const transId = `CLK-CANCEL-${Date.now()}`

  const prep = await clickPost("prepare", clickBody({ click_trans_id: transId }))
  expect(prep.error).toBe(0)
  expect(prep.click_trans_id).toBe(transId)
  expect(typeof prep.merchant_prepare_id).toBe("string")

  const comp = await clickPost(
    "complete",
    clickBody({ click_trans_id: transId, action: "1", error: "-1" }),
  )
  expect(comp.error).toBe(-9)

  const rows = await db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.externalId, transId))
  expect(rows[0].status).toBe("cancelled")
})

/* ── Payme ─────────────────────────────────────────── */

function paymeAuth(key = PAYME_KEY): string {
  return `Basic ${Buffer.from(`Paycom:${key}`).toString("base64")}`
}

async function paymePost(rpc: object, auth = paymeAuth()) {
  const res = await fetch(`${API_URL}/billing/payme/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", authorization: auth },
    body: JSON.stringify(rpc),
  })
  return res.json()
}

const acct = () => ({ plan: "pro", workspace: wsId })

test("Payme: wrong auth → -32504", async () => {
  const out = await paymePost(
    {
      jsonrpc: "2.0",
      id: "1",
      method: "CheckPerformTransaction",
      params: { amount: PRO_TIYIN, account: acct() },
    },
    paymeAuth("WRONG"),
  )
  expect(out.error.code).toBe(-32504)
})

test("Payme: CheckPerform without a checkout session → -31050", async () => {
  const out = await paymePost({
    jsonrpc: "2.0",
    id: "n1",
    method: "CheckPerformTransaction",
    params: { amount: PRO_TIYIN, account: acct() },
  })
  expect(out.error.code).toBe(-31050)
})

test("Payme: CreateTransaction without a checkout session → -31050", async () => {
  const out = await paymePost({
    jsonrpc: "2.0",
    id: "n2",
    method: "CreateTransaction",
    params: { id: `PAYME-NOSESS-${Date.now()}`, time: 1, amount: PRO_TIYIN, account: acct() },
  })
  expect(out.error.code).toBe(-31050)
})

test("Payme: CheckPerform → allow, Create → state 1, Perform → state 2 + sub active (idempotent replay)", async () => {
  const txnId = `PAYME-TXN-2001-${RUN}`
  await checkout("payme")

  const check = await paymePost({
    jsonrpc: "2.0",
    id: "1",
    method: "CheckPerformTransaction",
    params: { amount: PRO_TIYIN, account: acct() },
  })
  expect(check.result.allow).toBe(true)

  const create = await paymePost({
    jsonrpc: "2.0",
    id: "2",
    method: "CreateTransaction",
    params: { id: txnId, time: 1, amount: PRO_TIYIN, account: acct() },
  })
  expect(create.result.state).toBe(1)

  const perform = await paymePost({
    jsonrpc: "2.0",
    id: "3",
    method: "PerformTransaction",
    params: { id: txnId },
  })
  expect(perform.result.state).toBe(2)
  expect(await activeSubPlan()).toBe("pro")

  // Replay Perform — idempotent (still state 2, no error).
  const replay = await paymePost({
    jsonrpc: "2.0",
    id: "4",
    method: "PerformTransaction",
    params: { id: txnId },
  })
  expect(replay.result.state).toBe(2)
})

test("Payme: CheckPerform with wrong amount → -31001", async () => {
  // With billing periods there is no single "right" amount for a plan — it
  // depends on the chosen period — so the amount is validated against the
  // pending checkout session (the order). A wrong amount is therefore only
  // meaningful when an order exists: create one, then send a mismatched amount.
  await checkout("payme")
  const out = await paymePost({
    jsonrpc: "2.0",
    id: "1",
    method: "CheckPerformTransaction",
    params: { amount: 123, account: acct() },
  })
  expect(out.error.code).toBe(-31001)
})

/* ── Plan denormalization (subscriptions = source of truth) ── */

test("activateSubscription keeps workspaces.plan in sync with subscriptions.plan", async () => {
  await activateSubscription(wsId, "business")

  const subs = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, wsId))
  const ws = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, wsId))
  expect(subs[0].plan).toBe("business")
  expect(ws[0].plan).toBe("business")
})

// Голос не собран: нет номера и нет способа включить его у агента. Публичный
// /billing/plans при этом отдавал цены за минуту — обещание, которое некому
// исполнить, и его читают в том числе ИИ-ассистенты. Тарифы на звонки должны
// появляться только вместе с самой функцией (NEXT_PUBLIC_VOICE_READY).
test("GET /billing/plans не публикует тарифы на звонки, пока голос выключен", async () => {
  const res = await fetch(`${API_URL}/billing/plans`)
  expect(res.ok).toBe(true)
  const body = (await res.json()) as { voice: unknown[]; plans: unknown[] }
  expect(body.voice).toEqual([])
  // Обычные тарифы при этом на месте — прячем голос, а не всю витрину.
  expect(body.plans.length).toBeGreaterThan(0)
})
