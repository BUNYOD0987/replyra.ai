import { PAID_PLANS, PLANS, type PlanId, VOICE_PLANS, getPlan } from "@replyra/shared"
import { Elysia, t } from "elysia"
import { createCheckoutSession } from "../../services/billing"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * Public billing module: plans list + authenticated checkout link generation.
 * The webhook endpoints (payme/click) are separate modules mounted alongside.
 */
export const billingModule = new Elysia({ prefix: "/billing", tags: ["billing"] })
  .use(authPlugin)
  // Public: list all plans (no auth required — for landing page pricing)
  .get("/plans", () => ({
    plans: Object.values(PLANS).filter((p) => p.id !== "start"),
    voice: VOICE_PLANS,
    paid: PAID_PLANS,
  }))
  // Authenticated: generate a checkout URL for a plan + provider
  .post(
    "/checkout",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const plan = getPlan(body.planId)
      if (!plan) {
        set.status = 400
        return { error: "invalid_plan" }
      }
      if (!PAID_PLANS.includes(plan.id as PlanId)) {
        set.status = 400
        return { error: "plan_is_free" }
      }

      // Record the checkout intent BEFORE handing out the redirect URL. The
      // webhooks (Click prepare / Payme CreateTransaction) only accept
      // transactions that match a pending session, so a leaked webhook secret
      // cannot activate subscriptions for arbitrary workspace ids.
      await createCheckoutSession({
        workspaceId: ws.id,
        planId: plan.id,
        provider: body.provider,
      })

      const checkoutUrl = generateCheckoutUrl(body.provider, plan.id, ws.id, plan.priceUZS)

      return { checkoutUrl, amountUZS: plan.priceUZS }
    },
    {
      auth: true,
      body: t.Object({
        planId: t.String(),
        provider: t.Union([t.Literal("payme"), t.Literal("click")]),
      }),
    },
  )
  // Authenticated: current subscription + usage
  .get(
    "/subscription",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const { getWorkspaceSubscription } = await import("../../services/billing")
      const { getMonthUsage } = await import("../../services/quota")
      const sub = await getWorkspaceSubscription(ws.id)
      const usage = await getMonthUsage(ws.id)
      return {
        plan: sub.plan,
        status: sub.status,
        messageQuota: sub.messageQuota,
        periodEnd: sub.periodEnd,
        usage: usage,
      }
    },
    { auth: true },
  )

/** Build a provider-specific checkout URL for redirect. */
function generateCheckoutUrl(
  provider: "payme" | "click",
  planId: string,
  workspaceId: string,
  amountUZS: number,
): string {
  if (provider === "payme") {
    const merchantId = process.env.PAYME_MERCHANT_ID ?? "test"
    const base = process.env.PAYME_CHECKOUT_URL ?? "https://test.paycom.uz"
    const amountTiyin = amountUZS * 100
    // Account fields must match the Payme webhook parser (account.plan +
    // account.workspace).
    return `${base}?m=${merchantId};ac.plan=${planId};ac.workspace=${workspaceId};a=${amountTiyin}`
  }
  // Click: merchant_trans_id carries the composite "planId:workspaceId".
  const serviceId = process.env.CLICK_SERVICE_ID ?? "test"
  const merchantId = process.env.CLICK_MERCHANT_USER_ID ?? "test"
  const base = process.env.CLICK_BASE_URL ?? "https://test.click.uz"
  const transactionParam = `${planId}:${workspaceId}`
  return `${base}/services/pay?service_id=${serviceId}&merchant_id=${merchantId}&amount=${amountUZS}&transaction_param=${transactionParam}`
}
