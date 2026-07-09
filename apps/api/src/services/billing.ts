import { eq, and, sql } from "drizzle-orm";
import { db, schema } from "@linza/db";
import { getPlan, type PlanId, BILLING_PERIOD_DAYS } from "@linza/shared";

/**
 * Payment state machine (shared by Payme and Click).
 *
 *   created ──▶ performing ──▶ performed
 *      │                          │
 *      └──▶ cancelling ──▶ cancelled ◀── (cancel from any pre-performed state)
 *
 * Idempotency: every transition checks the current state; re-calling the same
 * webhook method with the same external id returns the stored result instead
 * of creating a duplicate.
 */
export const PAYMENT_STATES = [
  "created",
  "performing",
  "performed",
  "cancelling",
  "cancelled",
] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

/** Find a payment by provider + external transaction id (idempotency key). */
export async function findPayment(provider: string, externalId: string) {
  const rows = await db
    .select()
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.provider, provider),
        eq(schema.payments.externalId, externalId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** Create a payment in the "created" state. */
export async function createPayment(args: {
  workspaceId: string;
  provider: "click" | "payme";
  amountUZS: number;
  externalId: string;
  planId: PlanId;
}) {
  const [payment] = await db
    .insert(schema.payments)
    .values({
      workspaceId: args.workspaceId,
      provider: args.provider,
      amount: args.amountUZS * 100, // store in tiyin
      currency: "UZS",
      status: "created",
      externalId: args.externalId,
      metaJson: JSON.stringify({ planId: args.planId }),
    })
    .returning();
  return payment;
}

/**
 * Transition a payment to a new state.
 * Validates that the transition is legal; throws on illegal transitions.
 * Returns the updated payment row.
 */
export async function transitionPayment(
  paymentId: string,
  newState: PaymentState,
) {
  const current = await db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.id, paymentId))
    .limit(1);
  if (!current[0]) throw new Error("PAYMENT_NOT_FOUND");

  const from = current[0].status as PaymentState;
  if (!isValidTransition(from, newState)) {
    throw new Error(`INVALID_TRANSITION:${from}:${newState}`);
  }

  const [updated] = await db
    .update(schema.payments)
    .set({ status: newState, externalTime: new Date() })
    .where(eq(schema.payments.id, paymentId))
    .returning();
  return updated;
}

/** Check whether a state transition is legal per the state machine. */
export function isValidTransition(from: PaymentState, to: PaymentState): boolean {
  const allowed: Record<PaymentState, PaymentState[]> = {
    created: ["performing", "cancelling"],
    performing: ["performed", "cancelling"],
    performed: ["cancelled"], // refund
    cancelling: ["cancelled"],
    cancelled: [],
  };
  return allowed[from]?.includes(to) ?? false;
}

/**
 * Activate (or extend) the workspace subscription for a plan.
 * Idempotent: if the subscription is already on this plan and active, no-op.
 */
export async function activateSubscription(
  workspaceId: string,
  planId: PlanId,
) {
  const plan = getPlan(planId);
  if (!plan) throw new Error(`UNKNOWN_PLAN:${planId}`);

  const existing = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, workspaceId))
    .limit(1);

  const periodEnd = new Date(
    Date.now() + BILLING_PERIOD_DAYS * 24 * 60 * 60 * 1000,
  );

  if (existing[0]) {
    // Only update if the plan changed or the period ended
    const sub = existing[0];
    if (sub.plan === planId && sub.status === "active" && sub.periodEnd && sub.periodEnd > new Date()) {
      return sub; // idempotent — already active on this plan
    }
    const [updated] = await db
      .update(schema.subscriptions)
      .set({ plan: planId, status: "active", messageQuota: plan.messageQuota, periodEnd })
      .where(eq(schema.subscriptions.id, sub.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(schema.subscriptions)
    .values({
      workspaceId,
      plan: planId,
      status: "active",
      messageQuota: plan.messageQuota,
      periodEnd,
    })
    .returning();
  return created;
}

/** Get the active subscription for a workspace, or a free default. */
export async function getWorkspaceSubscription(workspaceId: string) {
  const rows = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, workspaceId))
    .limit(1);
  if (rows[0] && rows[0].status === "active") return rows[0];
  // Default: free tier
  return {
    workspaceId,
    plan: "free" as PlanId,
    status: "active" as const,
    messageQuota: getPlan("free")?.messageQuota ?? 500,
    periodEnd: null,
  };
}
