import { db, schema } from "@replyra/db"
import { type PlanId, getPlan } from "@replyra/shared"
import { eq } from "drizzle-orm"
import { Elysia } from "elysia"
import {
  activateSubscription,
  confirmPayment,
  consumeCheckoutSession,
  createPayment,
  findPayment,
  findPendingCheckoutSession,
  revokeSubscriptionAfterRefund,
  transitionPayment,
} from "../../services/billing"

/**
 * Payme Merchant JSON-RPC 2.0 endpoint.
 * Spec: developer.help.paycom.uz
 *
 * Auth: HTTP Basic, username "Paycom", password = PAYME_KEY.
 * All amounts in tiyin (1 UZS = 100 tiyin).
 *
 * Methods implemented:
 *  - CheckPerformTransaction  (can this transaction be created?)
 *  - CreateTransaction        (create a holding transaction)
 *  - PerformTransaction       (confirm / capture)
 *  - CancelTransaction        (void / refund)
 *  - CheckTransaction         (status lookup)
 *  - GetStatement             (list transactions for a period)
 */
export const paymeModule = new Elysia({ prefix: "/billing/payme", tags: ["billing"] })
  // Payme calls this endpoint server-to-server; no browser session/CORS needed.
  .post("/", async ({ request, set }) => {
    // --- Basic auth: Paycom:{PAYME_KEY} ---
    // Fail closed: without a configured key, Basic auth is the only gate on a
    // webhook that activates paid subscriptions — never accept when unset.
    const paymeKey = process.env.PAYME_KEY
    const authHeader = request.headers.get("authorization") ?? ""
    const expected = paymeKey
      ? `Basic ${Buffer.from(`Paycom:${paymeKey}`).toString("base64")}`
      : null
    if (!expected || authHeader !== expected) {
      set.status = 200 // Payme expects 200 with error body, not 401
      return paymeError(null, -32504, "Insufficient privilege to perform this method.")
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body.method !== "string") {
      return paymeError(body?.id ?? null, -32600, "Invalid JSON-RPC request.")
    }

    const { method, params, id } = body

    try {
      switch (method) {
        case "CheckPerformTransaction":
          return await handleCheckPerform(params, id)
        case "CreateTransaction":
          return await handleCreate(params, id)
        case "PerformTransaction":
          return await handlePerform(params, id)
        case "CancelTransaction":
          return await handleCancel(params, id)
        case "CheckTransaction":
          return await handleCheck(params, id)
        case "GetStatement":
          return await handleStatement(params, id)
        default:
          return paymeError(id, -32601, "Method not found.")
      }
    } catch (err) {
      console.error("[payme]", method, err)
      return paymeError(id, -31099, "Internal error.")
    }
  })

// --- Handlers ---

type PaymeParams = Record<string, unknown>

async function handleCheckPerform(params: PaymeParams, id: string) {
  const amount = Number(params.amount ?? 0)
  const planId = parsePlanFromAccount(params.account)

  if (!planId) return paymeError(id, -31099, "Invalid account.")
  const plan = getPlan(planId)
  if (!plan) return paymeError(id, -31050, "Plan not found.")

  // Only allow transactions that match a pending checkout session created by
  // an authenticated user. A leaked PAYME_KEY alone must not be enough to
  // activate subscriptions for arbitrary workspace ids.
  const workspaceId = parseWorkspaceFromAccount(params.account)
  if (!workspaceId) return paymeError(id, -31099, "Invalid account.")
  const session = await findPendingCheckoutSession({
    workspaceId,
    planId,
    provider: "payme",
  })
  if (!session) return paymeError(id, -31050, "Order not found.")

  // Amount is validated against the pending session (period total with the
  // discount applied) — NOT the fixed monthly price. That is what the user
  // actually agreed to pay at checkout.
  if (amount !== session.amount) {
    return paymeError(id, -31001, "Incorrect amount.")
  }

  return { jsonrpc: "2.0", id, result: { allow: true, detail: {} } }
}

async function handleCreate(params: PaymeParams, id: string) {
  const externalId = String(params.id ?? "")
  const existing = await findPayment("payme", externalId)
  if (existing) {
    // Idempotent: return the existing transaction
    return {
      jsonrpc: "2.0",
      id,
      result: {
        create_time: existing.externalTime?.getTime() ?? Date.now(),
        transaction: existing.id,
        state: stateToPaymeState(existing.status),
      },
    }
  }

  const planId = parsePlanFromAccount(params.account)
  if (!planId) return paymeError(id, -31099, "Invalid account.")
  const workspaceId = parseWorkspaceFromAccount(params.account)
  if (!workspaceId) return paymeError(id, -31099, "Invalid account.")

  const plan = getPlan(planId)
  if (!plan) return paymeError(id, -31050, "Plan not found.")

  // Same gate as CheckPerformTransaction: a payment may only be created
  // against a pending checkout session (see services/billing.ts).
  const session = await findPendingCheckoutSession({
    workspaceId,
    planId,
    provider: "payme",
  })
  if (!session) return paymeError(id, -31050, "Order not found.")
  if (Number(params.amount ?? 0) !== session.amount) {
    return paymeError(id, -31001, "Incorrect amount.")
  }

  // Atomically claim the session (conditional UPDATE ... WHERE status =
  // 'pending' RETURNING) BEFORE creating the payment row. This closes the
  // race where two concurrent CreateTransaction calls both pass the
  // pending-session check above and both insert a payment: only the caller
  // that wins the claim proceeds to createPayment; the loser falls back to
  // the same idempotent-replay response used for a retried request.
  const claimed = await consumeCheckoutSession(session.id)
  if (!claimed) {
    const existing = await findPayment("payme", externalId)
    if (existing) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          create_time: existing.externalTime?.getTime() ?? Date.now(),
          transaction: existing.id,
          state: stateToPaymeState(existing.status),
        },
      }
    }
    return paymeError(id, -31050, "Order not found.")
  }

  const payment = await createPayment({
    workspaceId,
    provider: "payme",
    amountTiyin: session.amount,
    externalId,
    planId,
    periodMonths: session.periodMonths,
  })

  return {
    jsonrpc: "2.0",
    id,
    result: {
      create_time: Date.now(),
      transaction: payment.id,
      state: 1, // Created
    },
  }
}

async function handlePerform(params: PaymeParams, id: string) {
  const externalId = String(params.id ?? "")
  const paymentId = String(params.transaction ?? "")
  const payment = await findPayment("payme", externalId)
  const target = payment ?? (await findPaymentById(paymentId))

  if (!target) return paymeError(id, -31003, "Transaction not found.")

  const planId = parsePlanFromMeta(target.metaJson)

  // Idempotent: if already performed, answer with the existing result. The
  // confirm call is still made — it re-activates the subscription, so a
  // payment left "paid but not provisioned" heals on the provider's retry.
  if (target.status === "performed") {
    await confirmPayment(target.id, planId).catch((e) => {
      console.error("[payme] re-activation on replay failed", target.id, e)
    })
    return {
      jsonrpc: "2.0",
      id,
      result: {
        perform_time: target.externalTime?.getTime() ?? Date.now(),
        transaction: target.id,
        state: 2,
      },
    }
  }

  // Access first, "paid" second: a failure here leaves the payment unconfirmed
  // and Payme retries. The old order captured the money and lost the plan.
  try {
    await confirmPayment(target.id, planId)
  } catch (e) {
    console.error("[payme] confirm failed", target.id, e)
    return paymeError(id, -31008, "Could not perform transaction.")
  }

  return {
    jsonrpc: "2.0",
    id,
    result: { perform_time: Date.now(), transaction: target.id, state: 2 },
  }
}

async function handleCancel(params: PaymeParams, id: string) {
  const paymentId = String(params.transaction ?? "")
  const target = await findPaymentById(paymentId)
  if (!target) return paymeError(id, -31003, "Transaction not found.")

  if (target.status === "cancelled") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        cancel_time: target.externalTime?.getTime() ?? Date.now(),
        transaction: target.id,
        state: -2,
      },
    }
  }

  // A performed payment goes straight to cancelled (that is the refund path);
  // anything earlier passes through cancelling.
  const wasPerformed = target.status === "performed"
  if (wasPerformed) {
    await transitionPayment(target.id, "cancelled")
  } else {
    const updated = await transitionPayment(target.id, "cancelling")
    await transitionPayment(updated.id, "cancelled")
  }
  // Refunding the money must also take back what it bought. Without this the
  // customer kept the plan and its quota until the period ended.
  if (wasPerformed) await revokeSubscriptionAfterRefund(target.workspaceId)

  return {
    jsonrpc: "2.0",
    id,
    result: { cancel_time: Date.now(), transaction: target.id, state: -2 },
  }
}

async function handleCheck(params: PaymeParams, id: string) {
  const target = await findPaymentById(String(params.transaction ?? ""))
  if (!target) return paymeError(id, -31003, "Transaction not found.")

  return {
    jsonrpc: "2.0",
    id,
    result: {
      create_time: target.createdAt.getTime(),
      perform_time: target.status === "performed" ? (target.externalTime?.getTime() ?? 0) : 0,
      cancel_time: target.status === "cancelled" ? (target.externalTime?.getTime() ?? 0) : 0,
      amount: target.amount,
      state: stateToPaymeState(target.status),
      reason: null,
    },
  }
}

async function handleStatement(_params: PaymeParams, id: string) {
  // Minimal implementation: return empty list (Payme reconciles via CheckTransaction)
  return { jsonrpc: "2.0", id, result: { transactions: [] } }
}

// --- Helpers ---

function paymeError(id: string | null, code: number, message: string) {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message, data: null },
  }
}

function parsePlanFromAccount(account: unknown): PlanId | null {
  if (!account || typeof account !== "object") return null
  const plan = (account as Record<string, string>)?.plan
  return (plan as PlanId) ?? null
}

function parseWorkspaceFromAccount(account: unknown): string | null {
  if (!account || typeof account !== "object") return null
  const ws = (account as Record<string, unknown>).workspace
  return typeof ws === "string" && ws.length > 0 ? ws : null
}

function parsePlanFromMeta(metaJson: string | null): PlanId | null {
  if (!metaJson) return null
  try {
    const meta = JSON.parse(metaJson)
    return (meta.planId as PlanId) ?? null
  } catch {
    return null
  }
}

function stateToPaymeState(status: string): number {
  switch (status) {
    case "created":
      return 1
    case "performed":
      return 2
    case "cancelled":
      return -2
    default:
      return 1
  }
}

// Direct DB access helper for handlers that resolve by internal payment id.
async function findPaymentById(id: string) {
  const rows = await db.select().from(schema.payments).where(eq(schema.payments.id, id)).limit(1)
  return rows[0] ?? null
}
