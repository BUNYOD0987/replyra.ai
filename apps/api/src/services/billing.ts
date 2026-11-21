import { db, schema } from "@replyra/db"
import {
  type BillingPeriodMonths,
  type PlanId,
  getPlan,
  isBillingPeriod,
  periodPriceTiyin,
} from "@replyra/shared"
import { and, desc, eq, gt, sql } from "drizzle-orm"

/** Add whole calendar months to a date (used for subscription periodEnd). */
function addMonths(from: Date, months: number): Date {
  const d = new Date(from)
  d.setMonth(d.getMonth() + months)
  return d
}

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
] as const
export type PaymentState = (typeof PAYMENT_STATES)[number]

/** Find a payment by provider + external transaction id (idempotency key). */
export async function findPayment(provider: string, externalId: string) {
  const rows = await db
    .select()
    .from(schema.payments)
    .where(and(eq(schema.payments.provider, provider), eq(schema.payments.externalId, externalId)))
    .limit(1)
  return rows[0] ?? null
}

/** Create a payment in the "created" state. */
export async function createPayment(args: {
  workspaceId: string
  // polar — оплаты картой/Apple Pay/Google Pay через Polar (Merchant of Record).
  provider: "click" | "payme" | "polar"
  // Минорные единицы валюты платежа: тийины для UZS, центы для USD (polar).
  amountTiyin: number
  currency?: "UZS" | "USD"
  externalId: string
  planId: PlanId
  periodMonths: number
}) {
  const [payment] = await db
    .insert(schema.payments)
    .values({
      workspaceId: args.workspaceId,
      provider: args.provider,
      amount: args.amountTiyin,
      currency: args.currency ?? "UZS",
      status: "created",
      externalId: args.externalId,
      // periodMonths rides alongside planId so confirmPayment knows how long to
      // extend the subscription (same pattern as planId — no dedicated column).
      metaJson: JSON.stringify({ planId: args.planId, periodMonths: args.periodMonths }),
    })
    .returning()
  return payment
}

/** Checkout sessions are valid for 24 hours after being issued. */
const CHECKOUT_SESSION_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Record a checkout intent BEFORE redirecting the user to the provider.
 *
 * The Payme/Click webhooks only accept transactions that match a pending
 * session, so a leaked webhook secret (PAYME_KEY / CLICK_SECRET_KEY) cannot
 * activate subscriptions for arbitrary workspace ids.
 */
export async function createCheckoutSession(args: {
  workspaceId: string
  planId: PlanId
  provider: "click" | "payme" | "polar"
  periodMonths: BillingPeriodMonths
}) {
  const plan = getPlan(args.planId)
  if (!plan) throw new Error(`UNKNOWN_PLAN:${args.planId}`)
  const [session] = await db
    .insert(schema.checkoutSessions)
    .values({
      workspaceId: args.workspaceId,
      planId: args.planId,
      provider: args.provider,
      // Period total with discount applied — the source of truth the webhooks
      // validate the incoming amount against (not the fixed monthly price).
      amount: periodPriceTiyin(plan, args.periodMonths),
      periodMonths: args.periodMonths,
      status: "pending",
      expiresAt: new Date(Date.now() + CHECKOUT_SESSION_TTL_MS),
    })
    .returning()
  return session
}

/** Most recent pending, unexpired session for (workspace, plan, provider). */
export async function findPendingCheckoutSession(args: {
  workspaceId: string
  planId: string
  provider: "click" | "payme" | "polar"
}) {
  const rows = await db
    .select()
    .from(schema.checkoutSessions)
    .where(
      and(
        eq(schema.checkoutSessions.workspaceId, args.workspaceId),
        eq(schema.checkoutSessions.planId, args.planId),
        eq(schema.checkoutSessions.provider, args.provider),
        eq(schema.checkoutSessions.status, "pending"),
        gt(schema.checkoutSessions.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.checkoutSessions.createdAt))
    .limit(1)
  return rows[0] ?? null
}

/**
 * Mark a session consumed once a payment row has been created for it — from
 * then on the payment row (idempotent by externalId) owns the flow.
 * Only flips pending sessions; returns null if it was already consumed.
 */
export async function consumeCheckoutSession(sessionId: string) {
  const [updated] = await db
    .update(schema.checkoutSessions)
    .set({ status: "consumed" })
    .where(
      and(eq(schema.checkoutSessions.id, sessionId), eq(schema.checkoutSessions.status, "pending")),
    )
    .returning()
  return updated ?? null
}

/**
 * Transition a payment to a new state.
 * Validates that the transition is legal; throws on illegal transitions.
 * Returns the updated payment row.
 */
export async function transitionPayment(paymentId: string, newState: PaymentState) {
  const current = await db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.id, paymentId))
    .limit(1)
  if (!current[0]) throw new Error("PAYMENT_NOT_FOUND")

  const from = current[0].status as PaymentState
  if (!isValidTransition(from, newState)) {
    throw new Error(`INVALID_TRANSITION:${from}:${newState}`)
  }

  // The UPDATE re-states the expected `from` status, so two concurrent
  // callbacks for the same payment cannot both win: the loser matches no row.
  // Read-then-write without this guard advertised a state machine it did not
  // actually enforce.
  const [updated] = await db
    .update(schema.payments)
    .set({ status: newState, externalTime: new Date() })
    .where(and(eq(schema.payments.id, paymentId), eq(schema.payments.status, from)))
    .returning()
  if (!updated) throw new Error(`CONCURRENT_TRANSITION:${from}:${newState}`)
  return updated
}

/**
 * Confirm a payment and grant what was bought.
 *
 * ORDER MATTERS, and it used to be the wrong way round in both providers: the
 * payment was marked `performed` first and the subscription activated after,
 * in separate transactions. If activation threw — a database blip, a cold
 * start — the customer's money was captured and the plan was never granted,
 * and the provider's retry hit the "already performed" early return and
 * answered success without ever activating. Silent, permanent, and invisible
 * except for one console line.
 *
 * Access is granted first because `activateSubscription` is idempotent, so a
 * retry costs nothing; a payment marked paid without access is not recoverable
 * by any retry. The already-performed path re-activates too, so a workspace
 * left in that state by the old code heals on the next callback.
 */
export async function confirmPayment(paymentId: string, planId: PlanId | null): Promise<void> {
  const [payment] = await db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.id, paymentId))
    .limit(1)
  if (!payment) throw new Error("PAYMENT_NOT_FOUND")

  // How many months this payment bought — stored in metaJson alongside planId.
  const months = periodFromMeta(payment.metaJson)
  // Воркспейса нет — аккаунт удалён, а запись о платеже осталась (set null).
  // Выдавать тариф некому; сам платёж проводим, чтобы учёт сошёлся.
  const workspaceId = payment.workspaceId

  if (payment.status === "performed") {
    if (planId && workspaceId) await activateSubscription(workspaceId, planId, months)
    return
  }

  if (payment.status === "created") await transitionPayment(payment.id, "performing")
  if (planId && workspaceId) await activateSubscription(workspaceId, planId, months)
  await transitionPayment(payment.id, "performed")
}

/** Read the billing period (months) from a payment's metaJson; default 1. */
function periodFromMeta(metaJson: string | null): BillingPeriodMonths {
  try {
    const m = Number(JSON.parse(metaJson ?? "{}").periodMonths)
    return isBillingPeriod(m) ? m : 1
  } catch {
    return 1
  }
}

/** Check whether a state transition is legal per the state machine. */
export function isValidTransition(from: PaymentState, to: PaymentState): boolean {
  const allowed: Record<PaymentState, PaymentState[]> = {
    created: ["performing", "cancelling"],
    performing: ["performed", "cancelling"],
    performed: ["cancelled"], // refund
    cancelling: ["cancelled"],
    cancelled: [],
  }
  return allowed[from]?.includes(to) ?? false
}

/**
 * Activate (or extend) the workspace subscription for a plan.
 * Idempotent: if the subscription is already on this plan and active, no-op.
 *
 * periodMonths = null — бессрочно (periodEnd null): так консоль выдаёт
 * Enterprise по договору, иначе он молча откатывался на Start через месяц.
 * manual — тариф выдан из консоли, а не куплен; «Доход/мес» его не считает.
 * Покупка (заявка, онлайн-оплата) снимает признак.
 *
 * `subscriptions.plan` is the SOURCE OF TRUTH for the workspace plan.
 * `workspaces.plan` is a denormalized cache of it and is updated in the SAME
 * transaction — never write one without the other. (The only other writer of
 * workspaces.plan is the signup hook in lib/auth.ts, which seeds "free" for a
 * brand-new workspace with no subscription.)
 */
export async function activateSubscription(
  workspaceId: string,
  planId: PlanId,
  periodMonths: BillingPeriodMonths | null = 1,
  opts: { manual?: boolean } = {},
) {
  const plan = getPlan(planId)
  if (!plan) throw new Error(`UNKNOWN_PLAN:${planId}`)
  const manual = opts.manual ?? false

  // periodEnd = now + N months. Set from now (not stacked onto a remaining
  // period) — a provider retry of the same payment re-sets it to ≈the same
  // value, which is idempotent enough; genuine renewals typically land at/after
  // expiry anyway.
  const periodEnd = periodMonths === null ? null : addMonths(new Date(), periodMonths)

  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.workspaceId, workspaceId))
      .limit(1)

    let subscription: typeof schema.subscriptions.$inferSelect
    if (existing[0]) {
      const [updated] = await tx
        .update(schema.subscriptions)
        .set({ plan: planId, status: "active", messageQuota: plan.messageQuota, periodEnd, manual })
        .where(eq(schema.subscriptions.id, existing[0].id))
        .returning()
      subscription = updated
    } else {
      const [created] = await tx
        .insert(schema.subscriptions)
        .values({
          workspaceId,
          plan: planId,
          status: "active",
          messageQuota: plan.messageQuota,
          periodEnd,
          manual,
        })
        .returning()
      subscription = created
    }

    // Sync the denormalized cache (also on the idempotent path, so any
    // pre-existing drift self-heals on the next activation).
    await tx
      .update(schema.workspaces)
      .set({ plan: subscription.plan })
      .where(eq(schema.workspaces.id, workspaceId))

    return subscription
  })
}

/** Get the active subscription for a workspace, or a free default. */
export async function getWorkspaceSubscription(workspaceId: string) {
  const rows = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, workspaceId))
    .limit(1)
  return effectiveSubscription(workspaceId, rows[0])
}

/**
 * Какой тариф у воркспейса на самом деле, по его строке из subscriptions.
 *
 * Вынесено из getWorkspaceSubscription, чтобы консоль разработчика, читающая
 * подписки всех клиентов одним запросом, применяла ТО ЖЕ правило. Пока она
 * читала кэш workspaces.plan, клиент с истёкшим периодом видел у себя «Start»,
 * а консоль — его прежний платный тариф.
 */
export function effectiveSubscription(
  workspaceId: string,
  sub: typeof schema.subscriptions.$inferSelect | undefined,
) {
  // Подписка действует до periodEnd, а не вечно. periodEnd записывался при
  // активации и не читался НИГДЕ: оплата за один месяц давала платный тариф
  // навсегда — ни джобы истечения, ни перевода в expired в коде нет. Проверяем
  // срок здесь, в единственной точке, через которую доступ к тарифу и
  // спрашивают: истекла — возвращаем free-дефолт, как будто платежа не было.
  const notExpired = !sub?.periodEnd || sub.periodEnd.getTime() > Date.now()
  if (sub && sub.status === "active" && notExpired) return sub
  // Default: free tier
  return {
    workspaceId,
    plan: "free" as PlanId,
    status: "active" as const,
    messageQuota: getPlan("free")?.messageQuota ?? 500,
    periodEnd: null,
    manual: false,
  }
}

/**
 * Revoke access after a refund.
 *
 * Cancelling a payment used to move the payment row to "cancelled" and touch
 * nothing else, so a refunded customer kept the plan and its quota until the
 * period ran out — the platform paid for a month of model calls it had been
 * paid back for.
 *
 * Downgrades to free rather than deleting the subscription: the workspace must
 * keep working, just on the plan it is actually entitled to.
 */
export async function revokeSubscriptionAfterRefund(workspaceId: string | null): Promise<void> {
  // Аккаунт уже удалён (payments.workspace_id обнулён) — отзывать нечего.
  if (!workspaceId) return
  const free = getPlan("free")
  await db.transaction(async (tx) => {
    await tx
      .update(schema.subscriptions)
      .set({ plan: "free", messageQuota: free?.messageQuota ?? 0, status: "active" })
      .where(eq(schema.subscriptions.workspaceId, workspaceId))
    await tx
      .update(schema.workspaces)
      .set({ plan: "free" })
      .where(eq(schema.workspaces.id, workspaceId))
  })
}
