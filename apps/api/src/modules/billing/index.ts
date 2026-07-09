import { Elysia, t } from "elysia";
import { PLANS, VOICE_PLANS, PAID_PLANS, type PlanId } from "@linza/shared";
import { createPayment } from "../../services/billing";
import { requireUserWorkspace } from "../../services/workspace";
import { authPlugin } from "../auth/plugin";
import { getPlan } from "@linza/shared";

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
      const ws = await requireUserWorkspace(user.id);
      const plan = getPlan(body.planId);
      if (!plan) {
        set.status = 400;
        return { error: "invalid_plan" };
      }
      if (!PAID_PLANS.includes(plan.id as PlanId)) {
        set.status = 400;
        return { error: "plan_is_free" };
      }

      const externalId = `${body.planId}:${ws.id}:${Date.now()}`;
      const payment = await createPayment({
        workspaceId: ws.id,
        provider: body.provider,
        amountUZS: plan.priceUZS,
        externalId,
        planId: plan.id,
      });

      const checkoutUrl = generateCheckoutUrl(
        body.provider,
        externalId,
        plan.priceUZS,
      );

      return { paymentId: payment.id, checkoutUrl, amountUZS: plan.priceUZS };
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
      const ws = await requireUserWorkspace(user.id);
      const { getWorkspaceSubscription } = await import("../../services/billing");
      const { getMonthUsage } = await import("../../services/quota");
      const sub = await getWorkspaceSubscription(ws.id);
      const usage = await getMonthUsage(ws.id);
      return {
        plan: sub.plan,
        status: sub.status,
        messageQuota: sub.messageQuota,
        periodEnd: sub.periodEnd,
        usage: usage,
      };
    },
    { auth: true },
  );

/** Build a provider-specific checkout URL for redirect. */
function generateCheckoutUrl(
  provider: "payme" | "click",
  transactionParam: string,
  amountUZS: number,
): string {
  if (provider === "payme") {
    const merchantId = process.env.PAYME_MERCHANT_ID ?? "test";
    const base = process.env.PAYME_CHECKOUT_URL ?? "https://test.paycom.uz";
    const amountTiyin = amountUZS * 100;
    return `${base}?m=${merchantId};ac.id=${transactionParam};a=${amountTiyin}`;
  }
  // click
  const serviceId = process.env.CLICK_SERVICE_ID ?? "test";
  const merchantId = process.env.CLICK_MERCHANT_USER_ID ?? "test";
  const base = process.env.CLICK_BASE_URL ?? "https://test.click.uz";
  return `${base}/services/pay?service_id=${serviceId}&merchant_id=${merchantId}&amount=${amountUZS}&transaction_param=${transactionParam}`;
}
