import Elysia, { t } from "elysia";
import { ctx } from "../../../lib/context";
import { subscriptions } from "@workspace/db";
import { eq } from "@workspace/db";

/**
 * Checkout Controller — Polar.sh payment integration
 *
 * Endpoints:
 * - POST /api/v1/checkout          — Create Polar checkout session
 * - POST /api/v1/webhooks/polar    — Handle Polar subscription webhooks
 * - GET  /api/v1/subscription/status — Get current user's subscription status
 *
 * Setup:
 * 1. Create products in https://sandbox.polar.sh (or polar.sh for production)
 * 2. Set env vars: POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET, POLAR_ORGANIZATION_ID
 *    POLAR_PRODUCT_ID_FREE, POLAR_PRODUCT_ID_PRO_MONTHLY, POLAR_PRODUCT_ID_PRO_ANNUAL
 * 3. Configure webhook URL in Polar dashboard: https://yourapp.com/api/v1/webhooks/polar
 *    Events to subscribe: subscription.created, subscription.updated, subscription.canceled
 */

const POLAR_API_URL = "https://api.polar.sh";

// Map plan names to Polar product IDs from env
function getProductId(plan: "monthly" | "annual"): string {
  if (plan === "annual") {
    return process.env.POLAR_PRODUCT_ID_PRO_ANNUAL || "";
  }
  return process.env.POLAR_PRODUCT_ID_PRO_MONTHLY || "";
}

export const checkoutController = new Elysia({
  name: "checkoutController",
})
  .use(ctx)

  /**
   * POST /api/v1/checkout
   * Creates a Polar checkout session for the current user
   * Returns: { checkoutUrl: string }
   */
  .post(
    "/checkout",
    async ({ user, isAuthenticated, body, set }) => {
      if (!isAuthenticated || !user) {
        set.status = 401;
        return { error: "Authentication required" };
      }

      const productId = getProductId(body.plan);
      if (!productId) {
        set.status = 400;
        return { error: `No product ID configured for plan: ${body.plan}` };
      }

      const response = await fetch(`${POLAR_API_URL}/v1/checkouts`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.POLAR_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          product_id: productId,
          customer_email: user.email,
          metadata: {
            userId: user.id,
            plan: body.plan,
          },
          success_url: `${process.env.NEXT_PUBLIC_APP_URL}/dashboard?upgraded=true`,
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        set.status = 502;
        return { error: "Failed to create checkout session", details: error };
      }

      const checkout = await response.json() as { url: string };
      return { checkoutUrl: checkout.url };
    },
    {
      body: t.Object({
        plan: t.Union([t.Literal("monthly"), t.Literal("annual")]),
      }),
      detail: {
        tags: ["Payments"],
        summary: "Create Polar checkout session",
        description: "Creates a Polar.sh checkout session for upgrading to Pro",
      },
    }
  )

  /**
   * POST /api/v1/webhooks/polar
   * Handles incoming Polar webhook events
   * Must be registered in Polar dashboard as the webhook endpoint
   */
  .post(
    "/webhooks/polar",
    async ({ body, headers, drizzle, set }) => {
      // Verify webhook signature
      const signature = headers["webhook-signature"] || headers["x-polar-signature"];
      if (!signature || !process.env.POLAR_WEBHOOK_SECRET) {
        set.status = 400;
        return { error: "Missing webhook signature" };
      }

      // TODO: Implement proper HMAC signature verification
      // const expectedSig = createHmac('sha256', process.env.POLAR_WEBHOOK_SECRET)
      //   .update(rawBody).digest('hex');
      // if (signature !== `sha256=${expectedSig}`) { ... }

      const event = body as any;
      const { type, data } = event;

      try {
        switch (type) {
          case "subscription.created":
          case "subscription.updated": {
            const sub = data;
            const userId = sub.metadata?.userId || sub.customer?.email;
            if (!userId) break;

            // Upsert subscription record
            await drizzle
              .insert(subscriptions)
              .values({
                userId,
                polarSubscriptionId: sub.id,
                polarCustomerId: sub.customer_id,
                plan: sub.product_id === process.env.POLAR_PRODUCT_ID_PRO_ANNUAL ? "annual" : "monthly",
                status: sub.status, // active, canceled, past_due
                currentPeriodEnd: sub.current_period_end ? new Date(sub.current_period_end) : null,
              })
              .onConflictDoUpdate({
                target: subscriptions.polarSubscriptionId,
                set: {
                  status: sub.status,
                  currentPeriodEnd: sub.current_period_end ? new Date(sub.current_period_end) : null,
                  updatedAt: new Date(),
                },
              });
            break;
          }

          case "subscription.canceled": {
            const sub = data;
            await drizzle
              .update(subscriptions)
              .set({ status: "canceled", updatedAt: new Date() })
              .where(eq(subscriptions.polarSubscriptionId, sub.id));
            break;
          }

          default:
            console.log(`[Polar Webhook] Unhandled event type: ${type}`);
        }

        return { received: true };
      } catch (error) {
        console.error("[Polar Webhook] Error processing event:", error);
        set.status = 500;
        return { error: "Webhook processing failed" };
      }
    },
    {
      detail: {
        tags: ["Payments"],
        summary: "Polar webhook handler",
        description:
          "Handles Polar.sh webhook events: subscription.created, subscription.updated, subscription.canceled",
      },
    }
  )

  /**
   * GET /api/v1/subscription/status
   * Returns the current user's subscription status
   */
  .get(
    "/subscription/status",
    async ({ user, isAuthenticated, drizzle, set }) => {
      if (!isAuthenticated || !user) {
        set.status = 401;
        return { error: "Authentication required" };
      }

      const [subscription] = await drizzle
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, user.id))
        .limit(1);

      if (!subscription) {
        return {
          plan: "free",
          status: "active",
          isPro: false,
        };
      }

      const isPro =
        subscription.status === "active" &&
        (subscription.currentPeriodEnd === null ||
          new Date(subscription.currentPeriodEnd) > new Date());

      return {
        plan: isPro ? subscription.plan : "free",
        status: subscription.status,
        isPro,
        currentPeriodEnd: subscription.currentPeriodEnd,
      };
    },
    {
      detail: {
        tags: ["Payments"],
        summary: "Get subscription status",
        description: "Returns the authenticated user's current subscription status",
      },
    }
  );
