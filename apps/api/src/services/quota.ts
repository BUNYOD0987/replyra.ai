import { db, schema } from "@replyra/db"
import { type PlanId, getPlanModel } from "@replyra/shared"
import { and, eq, gte, sql } from "drizzle-orm"
import { getWorkspaceSubscription } from "./billing"

/**
 * The AI Gateway model this workspace runs on, decided by its plan — the model
 * ladder is the core upsell. Resolved at generation time so a plan change takes
 * effect immediately.
 */
export async function getWorkspaceModel(workspaceId: string): Promise<string> {
  const sub = await getWorkspaceSubscription(workspaceId)
  return getPlanModel(sub.plan)
}

export type QuotaCheck = {
  allowed: boolean
  used: number
  quota: number
  planId: PlanId
  remaining: number
}

/** Count of AI replies (usage_events with kind='message') this billing month.
 *  Each reply records qty=1 — the plan quota ("xabar/oy") meters by message,
 *  not tokens. Token totals live in messages.tokensIn/tokensOut for analytics. */
export async function getMonthUsage(workspaceId: string): Promise<number> {
  const periodStart = startOfMonth()
  const rows = await db
    .select({ total: sql<number>`coalesce(sum(${schema.usageEvents.qty}), 0)::int` })
    .from(schema.usageEvents)
    .where(
      and(
        eq(schema.usageEvents.workspaceId, workspaceId),
        gte(schema.usageEvents.createdAt, periodStart),
      ),
    )
  return rows[0]?.total ?? 0
}

/**
 * Check whether the workspace can send another message.
 * quota = 0 means unlimited (enterprise).
 */
export async function checkQuota(workspaceId: string): Promise<QuotaCheck> {
  const sub = await getWorkspaceSubscription(workspaceId)
  const used = await getMonthUsage(workspaceId)
  const quota = sub.messageQuota ?? 0

  if (quota === 0) {
    // Unlimited plan
    return {
      allowed: true,
      used,
      quota: 0,
      planId: sub.plan as PlanId,
      remaining: Number.POSITIVE_INFINITY,
    }
  }

  const remaining = Math.max(0, quota - used)
  return {
    allowed: used < quota,
    used,
    quota,
    planId: sub.plan as PlanId,
    remaining,
  }
}

// NOTE: usage is written on the chat/telegram reply path (services/chat.ts
// `recordUsage` in onFinish, telegram-inbound worker). Quota is READ-only here
// — a second write would double-count and exhaust free quota at half.

/** Start of the current calendar month (used for usage reset). */
function startOfMonth(): Date {
  const d = new Date()
  d.setDate(1)
  d.setHours(0, 0, 0, 0)
  return d
}
