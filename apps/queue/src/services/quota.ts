import { db, schema } from "@replyra/db"
import { type PlanId, getPlan, getPlanModel } from "@replyra/shared"
import { and, eq, gte, sql } from "drizzle-orm"

/**
 * Quota gate for queue workers (Telegram / Instagram / WhatsApp).
 *
 * Mirrors apps/api/src/services/quota.ts but lives in the worker process so
 * the channel pipelines don't depend on the API app. Same semantics: sum of
 * usage_events.qty this calendar month vs the subscription's messageQuota;
 * quota = 0 means unlimited (enterprise).
 */

/** Active subscription for the workspace, or a free-tier default. */
async function getWorkspaceSubscription(workspaceId: string) {
  const [row] = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, workspaceId))
    .limit(1)
  // Подписка действует до periodEnd, а не вечно. periodEnd записывался при
  // активации и не читался НИГДЕ: оплата за один месяц давала платный тариф
  // навсегда — ни джобы истечения, ни перевода в expired в коде нет. Проверяем
  // срок здесь, в единственной точке, через которую доступ к тарифу и
  // спрашивают: истекла — возвращаем free-дефолт, как будто платежа не было.
  const notExpired = !row?.periodEnd || row.periodEnd.getTime() > Date.now()
  if (row && row.status === "active" && notExpired) return row
  return {
    workspaceId,
    plan: "free" as PlanId,
    status: "active" as const,
    messageQuota: getPlan("free")?.messageQuota ?? 500,
    periodEnd: null,
  }
}

/**
 * Начало расчётного окна квоты.
 *
 * Для платного тарифа — начало ОПЛАЧЕННОГО периода (periodEnd минус месяц),
 * а не 1-е число календарного месяца. Две шкалы не совпадали: клиент платил
 * 20-го, счётчик обнулялся 1-го — значит первый оплаченный месяц он получал
 * укороченным, а потом сразу двойную порцию. Для бесплатного тарифа
 * оплаченного периода нет, там честное календарное начало месяца.
 */
function usageWindowStart(periodEnd: Date | null): Date {
  if (!periodEnd) return startOfMonth()
  const start = new Date(periodEnd)
  start.setMonth(start.getMonth() - 1)
  // Период уже истёк (подписка не продлена) — считаем от календарного месяца,
  // иначе окно уехало бы в прошлое и квота выглядела бы нетронутой.
  return start.getTime() > Date.now() ? startOfMonth() : start
}

/** Count of AI replies (usage_events with kind='message') this billing month.
 *  Each reply records qty=1 — the plan quota ("xabar/oy") meters by message,
 *  not tokens. Token totals live in messages.tokensIn/tokensOut for analytics. */
async function getMonthUsage(workspaceId: string, periodEnd: Date | null = null): Promise<number> {
  const periodStart = usageWindowStart(periodEnd)
  const rows = await db
    .select({
      total: sql<number>`coalesce(sum(${schema.usageEvents.qty}), 0)::int`,
    })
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
 * Whether the workspace may process another inbound message.
 * quota = 0 means unlimited (enterprise).
 */
export async function isWithinQuota(workspaceId: string): Promise<boolean> {
  const sub = await getWorkspaceSubscription(workspaceId)
  const quota = sub.messageQuota ?? 0
  if (quota === 0) return true // unlimited
  const used = await getMonthUsage(workspaceId, sub.periodEnd)
  return used < quota
}

/**
 * The AI model this workspace's replies run on, decided by its plan. Higher
 * plan → more capable model. Read at generation time so a plan change (incl.
 * an admin one) takes effect on the very next message.
 */
export async function getWorkspaceModel(workspaceId: string): Promise<string> {
  const sub = await getWorkspaceSubscription(workspaceId)
  return getPlanModel(sub.plan)
}

/** Start of the current calendar month (usage resets on the 1st). */
function startOfMonth(): Date {
  const d = new Date()
  d.setDate(1)
  d.setHours(0, 0, 0, 0)
  return d
}
