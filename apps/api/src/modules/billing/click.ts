import { createHash } from "node:crypto"
import { type PlanId, getPlan } from "@replyra/shared"
import { Elysia, t } from "elysia"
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
 * Click Shop API integration.
 * Spec: docs.click.uz (SHOP-API).
 *
 * Two endpoints called by Click server-to-server:
 *  - POST /billing/click/prepare  — action=0 (pre-authorize)
 *  - POST /billing/click/complete — action=1 (confirm or cancel)
 *
 * In the *complete request*, Click's `error` field carries the payment outcome
 * on Click's side: 0 = paid, < 0 = failed/cancelled by Click. (Click has no
 * "state 2 = paid" — that is Payme terminology.)
 *
 * Auth: sign_string = md5(click_trans_id + service_id + secret_key +
 *                         merchant_trans_id + amount + action + sign_time)
 *
 * Merchant *response* `error` codes per the official SHOP-API table:
 *    0 Success                -5 User does not exist
 *   -1 SIGN CHECK FAILED!     -6 Transaction does not exist
 *   -2 Incorrect amount       -7 Failed to update
 *   -3 Action not found       -8 Error in request from Click
 *   -4 Already paid           -9 Transaction cancelled
 */

const prepareBody = t.Object({
  click_trans_id: t.String(),
  service_id: t.String(),
  click_paydoc_id: t.Optional(t.String()),
  merchant_trans_id: t.String(),
  amount: t.String(),
  action: t.String(),
  error: t.Optional(t.String()),
  error_note: t.Optional(t.String()),
  sign_time: t.String(),
  sign_string: t.String(),
})

const completeBody = t.Object({
  click_trans_id: t.String(),
  service_id: t.String(),
  click_paydoc_id: t.Optional(t.String()),
  merchant_trans_id: t.String(),
  merchant_prepare_id: t.Optional(t.String()),
  amount: t.String(),
  action: t.String(),
  error: t.Optional(t.String()),
  error_note: t.Optional(t.String()),
  sign_time: t.String(),
  sign_string: t.String(),
})

export const clickModule = new Elysia({ prefix: "/billing/click", tags: ["billing"] })
  .post(
    "/prepare",
    async ({ body, set }) => {
      if (!verifyClickSignature(body)) {
        return clickResponse(set, body, -1, "SIGN CHECK FAILED!")
      }
      // action=0 is Prepare; anything else on this endpoint is a protocol error.
      if (body.action !== "0") {
        return clickResponse(set, body, -3, "Action not found")
      }

      const externalId = String(body.click_trans_id)
      const existing = await findPayment("click", externalId)
      if (existing) {
        // Idempotent replay
        return clickResponse(set, body, 0, "Success", { prepareId: existing.id })
      }

      // merchant_trans_id is our composite "planId:workspaceId" (built by checkout).
      const [planId, workspaceId = ""] = String(body.merchant_trans_id).split(":")
      const plan = getPlan(planId)
      if (!plan) return clickResponse(set, body, -5, "User does not exist")

      // Only accept transactions that match a pending checkout session created
      // by an authenticated user (see services/billing.ts). A forged
      // merchant_trans_id cannot create payments for arbitrary workspace ids.
      const session = await findPendingCheckoutSession({
        workspaceId,
        planId: plan.id,
        provider: "click",
      })
      if (!session) return clickResponse(set, body, -5, "Order not found")

      // Amount validated against the pending session (period total with the
      // discount), NOT the fixed monthly price. Click sends the amount in UZS
      // (som); ×100 → tiyin to compare with the stored session amount.
      const amountTiyin = Number(body.amount) * 100
      if (amountTiyin !== session.amount) {
        return clickResponse(set, body, -2, "Incorrect parameter amount")
      }

      // Atomically claim the session (conditional UPDATE ... WHERE status =
      // 'pending' RETURNING) BEFORE creating the payment row. This closes the
      // race where two concurrent prepare calls both pass the pending-session
      // check above and both insert a payment: only the caller that wins the
      // claim proceeds to createPayment; the loser falls back to the same
      // idempotent-replay response used for a retried request.
      const claimed = await consumeCheckoutSession(session.id)
      if (!claimed) {
        const existing = await findPayment("click", externalId)
        if (existing) {
          return clickResponse(set, body, 0, "Success", { prepareId: existing.id })
        }
        return clickResponse(set, body, -5, "Order not found")
      }

      const payment = await createPayment({
        workspaceId,
        provider: "click",
        amountTiyin: session.amount,
        externalId,
        planId: plan.id,
        periodMonths: session.periodMonths,
      })

      return clickResponse(set, body, 0, "Success", { prepareId: payment.id })
    },
    { body: prepareBody },
  )
  .post(
    "/complete",
    async ({ body, set }) => {
      if (!verifyClickSignature(body)) {
        return clickResponse(set, body, -1, "SIGN CHECK FAILED!")
      }
      // action=1 is Complete; anything else on this endpoint is a protocol error.
      if (body.action !== "1") {
        return clickResponse(set, body, -3, "Action not found")
      }

      const externalId = String(body.click_trans_id)
      const payment = await findPayment("click", externalId)
      if (!payment) {
        return clickResponse(set, body, -6, "Transaction does not exist")
      }

      // Click reports its payment outcome in `error`: 0 = paid, < 0 = failed
      // or cancelled on Click's side (there is no "status 2" in Click).
      const clickError = Number(body.error ?? 0)
      if (clickError < 0) {
        if (payment.status !== "cancelled") {
          try {
            if (payment.status === "performed") {
              // Refund: performed → cancelled is a legal direct transition.
              await transitionPayment(payment.id, "cancelled")
              // …and the access it bought goes with it. Without this the
              // refunded customer kept the plan and its quota until the period
              // ran out, on the platform's money.
              await revokeSubscriptionAfterRefund(payment.workspaceId)
            } else {
              await transitionPayment(payment.id, "cancelling")
              await transitionPayment(payment.id, "cancelled")
            }
          } catch (err) {
            // Never swallow: if the DB update failed, tell Click so it retries
            // instead of acking a cancellation we never recorded.
            console.error("[click] cancel transition failed", payment.id, err)
            return clickResponse(set, body, -7, "Failed to update")
          }
        }
        return clickResponse(set, body, -9, "Transaction cancelled", { confirmId: payment.id })
      }

      if (payment.status === "performed") {
        // Idempotent replay — already confirmed
        return clickResponse(set, body, 0, "Success", { confirmId: payment.id })
      }
      if (payment.status === "cancelled") {
        return clickResponse(set, body, -9, "Transaction cancelled", { confirmId: payment.id })
      }

      // Confirm payment. Access is granted before the payment is marked paid:
      // activation is idempotent so a retry is free, while a payment recorded
      // as paid with no plan behind it is not recoverable by any retry — and
      // the replay branch above would answer "Success" forever without ever
      // activating it.
      try {
        const meta = JSON.parse(payment.metaJson ?? "{}")
        await confirmPayment(payment.id, (meta.planId as PlanId | undefined) ?? null)
        return clickResponse(set, body, 0, "Success", { confirmId: payment.id })
      } catch (err) {
        // Never swallow: surface the failure so Click retries the complete.
        console.error("[click] complete failed", payment.id, err)
        return clickResponse(set, body, -7, "Failed to update")
      }
    },
    { body: completeBody },
  )

// --- Helpers ---

/**
 * Verify the Click sign_string.
 * Format: md5(click_trans_id + service_id + secret_key + merchant_trans_id + amount + action + sign_time)
 */
function verifyClickSignature(params: {
  click_trans_id: string
  service_id: string
  merchant_trans_id: string
  amount: string
  action: string
  sign_time: string
  sign_string: string
}): boolean {
  const secret = process.env.CLICK_SECRET_KEY
  // Fail closed: the sign_string is the ONLY auth on this webhook. Without a
  // configured secret, any attacker could forge a valid signature over the
  // known fields and trigger subscription activation.
  if (!secret) return false
  const raw = [
    params.click_trans_id,
    params.service_id,
    secret,
    params.merchant_trans_id,
    params.amount,
    params.action,
    params.sign_time,
  ].join("")
  const computed = createHash("md5").update(raw).digest("hex")
  return computed === params.sign_string
}

/** Build a Click SHOP-API response, echoing Click's ids per the spec. */
function clickResponse(
  set: { status?: number | string },
  req: { click_trans_id?: string; merchant_trans_id?: string },
  error: number,
  note: string,
  ids: { prepareId?: string; confirmId?: string } = {},
) {
  set.status = 200
  return {
    click_trans_id: req.click_trans_id ?? "",
    merchant_trans_id: req.merchant_trans_id ?? "",
    merchant_prepare_id: ids.prepareId ?? null,
    merchant_confirm_id: ids.confirmId ?? null,
    error,
    error_note: note,
  }
}
