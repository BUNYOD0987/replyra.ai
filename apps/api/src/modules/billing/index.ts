import { PAID_PLANS, PLANS, type PlanId, VOICE_PLANS, getPlan } from "@replyra/shared"
import { Elysia, t } from "elysia"
import { createCheckoutSession } from "../../services/billing"
import { buildCheckoutUrl } from "../../services/checkout-url"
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

      let checkoutUrl: string
      try {
        checkoutUrl = buildCheckoutUrl(body.provider, plan.id, ws.id, plan.priceUZS)
      } catch (err) {
        // Missing merchant credentials in production: fail with a clear message
        // instead of a 500 or a dead sandbox link that can't collect money.
        console.error("[billing] checkout url", err)
        set.status = 503
        return { error: "billing_not_configured" }
      }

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
