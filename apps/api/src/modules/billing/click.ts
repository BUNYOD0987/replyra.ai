import { createHash } from "node:crypto"
import { type PlanId, getPlan, planPriceTiyin } from "@linza/shared"
import { Elysia, t } from "elysia"
import {
  activateSubscription,
  consumeCheckoutSession,
  createPayment,
  findPayment,
  findPendingCheckoutSession,
  transitionPayment,
} from "../../services/billing"

/**
 * Click Shop API integration.
 * Spec: docs.click.uz
 *
 * Two endpoints called by Click server-to-server:
 *  - POST /billing/click/prepare  — pre-authorize
 *  - POST /billing/click/complete — confirm (status 2 = paid) or cancel (status < 0)
 *
 * Auth: sign_string = md5(click_trans_id + service_id + secret_key +
 *                         merchant_trans_id + amount + action + sign_time)
 *
 * Error codes per Click protocol:
 *   -1 auth failed, -2 bad param, -3 not found, -4 user not found,
 *   -5 no transaction, -6 cancelled, -7 update error, -8 wrong state,
 *   -9 amount mismatch
 */
export const clickModule = new Elysia({ prefix: "/billing/click", tags: ["billing"] })
  .post(
    "/prepare",
    async ({ body, set }) => {
      if (!verifyClickSignature(body)) {
        return clickResponse(set, -1, "Auth error")
      }

      const externalId = String(body.click_trans_id)
      const existing = await findPayment("click", externalId)
      if (existing) {
        // Idempotent
        return clickResponse(set, 0, "Success", Number(body.click_paydoc_id ?? 0))
      }

      // merchant_trans_id is our composite "planId:workspaceId" (built by checkout).
      const [planId, workspaceId = ""] = String(body.merchant_trans_id).split(":")
      const plan = getPlan(planId)
      if (!plan) return clickResponse(set, -4, "User/plan not found")

      const amountTiyin = Number(body.amount) * 100
      if (amountTiyin !== planPriceTiyin(plan)) {
        return clickResponse(set, -9, "Invalid amount")
      }

      // Only accept transactions that match a pending checkout session created
      // by an authenticated user (see services/billing.ts). A forged
      // merchant_trans_id cannot create payments for arbitrary workspace ids.
      const session = await findPendingCheckoutSession({
        workspaceId,
        planId: plan.id,
        provider: "click",
      })
      if (!session) return clickResponse(set, -5, "Order not found")

      const payment = await createPayment({
        workspaceId,
        provider: "click",
        amountUZS: plan.priceUZS,
        externalId,
        planId: plan.id,
      })
      await consumeCheckoutSession(session.id)

      return clickResponse(set, 0, "Success", Number(body.click_paydoc_id ?? 0), payment.id)
    },
    {
      body: t.Object({
        click_trans_id: t.String(),
        service_id: t.String(),
        click_paydoc_id: t.Optional(t.String()),
        merchant_trans_id: t.String(),
        amount: t.String(),
        action: t.String(),
        error: t.Optional(t.String()),
        sign_time: t.String(),
        sign_string: t.String(),
      }),
    },
  )
  .post(
    "/complete",
    async ({ body, set }) => {
      if (!verifyClickSignature(body)) {
        return clickResponse(set, -1, "Auth error")
      }

      const externalId = String(body.click_trans_id)
      const payment = await findPayment("click", externalId)
      if (!payment) {
        return clickResponse(set, -5, "Transaction not found")
      }

      const status = Number(body.error ?? 0)
      // status 2 = paid (action complete); negative = cancelled
      if (status < 0) {
        if (payment.status === "cancelled") {
          return clickResponse(set, 0, "Success", Number(body.click_paydoc_id ?? 0))
        }
        await transitionPayment(payment.id, "cancelling").catch(() => {})
        await transitionPayment(payment.id, "cancelled").catch(() => {})
        return clickResponse(set, 0, "Cancelled", Number(body.click_paydoc_id ?? 0))
      }

      if (payment.status === "performed") {
        // Idempotent — already confirmed
        return clickResponse(set, 0, "Success", Number(body.click_paydoc_id ?? 0))
      }

      // Confirm payment
      try {
        const performing = await transitionPayment(payment.id, "performing")
        await transitionPayment(performing.id, "performed")

        // Activate subscription
        const meta = JSON.parse(payment.metaJson ?? "{}")
        if (meta.planId) {
          await activateSubscription(payment.workspaceId, meta.planId as PlanId)
        }
        return clickResponse(set, 0, "Success", Number(body.click_paydoc_id ?? 0))
      } catch {
        return clickResponse(set, -7, "Error in update")
      }
    },
    {
      body: t.Object({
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
      }),
    },
  )

// --- Helpers ---

/**
 * Verify the Click sign_string.
 * Format: md5(click_trans_id + service_id + secret_key + merchant_trans_id + amount + action + sign_time)
 */
function verifyClickSignature(params: Record<string, string>): boolean {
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

function clickResponse(
  set: { status?: number | string },
  error: number,
  note: string,
  paydocId = 0,
  paymentId?: string,
) {
  set.status = 200
  return {
    click_trans_id: paymentId ?? "",
    merchant_trans_id: "",
    merchant_prepare_id: paymentId ?? null,
    error,
    error_note: note,
    click_paydoc_id: paydocId,
  }
}
