import { eq, sql, and, gte } from "drizzle-orm";
import { db, schema } from "@linza/db";
import { getPlan, type PlanId } from "@linza/shared";
import { getWorkspaceSubscription } from "./billing";

export type QuotaCheck = {
  allowed: boolean;
  used: number;
  quota: number;
  planId: PlanId;
  remaining: number;
};

/** Sum of tokens used in the current billing period (this month). */
export async function getMonthUsage(workspaceId: string): Promise<number> {
  const periodStart = startOfMonth();
  const rows = await db
    .select({ total: sql<number>`coalesce(sum(${schema.usageEvents.qty}), 0)::int` })
    .from(schema.usageEvents)
    .where(
      and(
        eq(schema.usageEvents.workspaceId, workspaceId),
        gte(schema.usageEvents.createdAt, periodStart),
      ),
    );
  return rows[0]?.total ?? 0;
}

/**
 * Check whether the workspace can send another message.
 * quota = 0 means unlimited (enterprise).
 */
export async function checkQuota(workspaceId: string): Promise<QuotaCheck> {
  const sub = await getWorkspaceSubscription(workspaceId);
  const used = await getMonthUsage(workspaceId);
  const quota = sub.messageQuota ?? 0;

  if (quota === 0) {
    // Unlimited plan
    return { allowed: true, used, quota: 0, planId: sub.plan as PlanId, remaining: Infinity };
  }

  const remaining = Math.max(0, quota - used);
  return {
    allowed: used < quota,
    used,
    quota,
    planId: sub.plan as PlanId,
    remaining,
  };
}

/** Increment usage for a workspace (called after each chat message). */
export async function recordUsage(
  workspaceId: string,
  kind: "message" | "embedding" | "ingestion",
  qty: number,
): Promise<void> {
  await db.insert(schema.usageEvents).values({ workspaceId, kind, qty });
}

/** Start of the current calendar month (used for usage reset). */
function startOfMonth(): Date {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}
