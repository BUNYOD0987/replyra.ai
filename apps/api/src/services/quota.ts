import { db, schema } from "@replyra/db"
import { type PlanId, getPlanModel } from "@replyra/shared"
import { and, eq, gte, inArray, sql } from "drizzle-orm"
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

/**
 * Начало расчётного окна квоты.
 *
 * Для платного тарифа — начало ОПЛАЧЕННОГО периода (periodEnd минус месяц),
 * а не 1-е число календарного месяца. Две шкалы не совпадали: клиент платил
 * 20-го, счётчик обнулялся 1-го — значит первый оплаченный месяц он получал
 * укороченным, а потом сразу двойную порцию. Для бесплатного тарифа
 * оплаченного периода нет, там честное календарное начало месяца.
 */
export function usageWindowStart(periodEnd: Date | null): Date {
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
export async function getMonthUsage(
  workspaceId: string,
  periodEnd: Date | null = null,
): Promise<number> {
  const periodStart = usageWindowStart(periodEnd)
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
 * Расход сразу по многим воркспейсам — для консоли разработчика.
 *
 * Окно у каждого своё и берётся из той же usageWindowStart, по которой лимит
 * применяется: консоль считала календарный месяц и показывала «2 / 2 000»
 * клиенту, у которого в сайдбаре честные «0 из 2 000» — купил тариф 10-го, и
 * расход до покупки в оплаченный период не входит.
 *
 * Запросов столько, сколько РАЗНЫХ окон: все бесплатные делят одно (начало
 * месяца), отдельный запрос нужен только платному со своим периодом. Это не
 * N+1 по числу клиентов, а суммирование остаётся в базе.
 */
export async function getUsageByWorkspace(
  subs: Array<{ workspaceId: string; periodEnd: Date | null }>,
): Promise<Map<string, number>> {
  const byWindow = new Map<number, string[]>()
  for (const s of subs) {
    const since = usageWindowStart(s.periodEnd).getTime()
    const ids = byWindow.get(since)
    if (ids) ids.push(s.workspaceId)
    else byWindow.set(since, [s.workspaceId])
  }
  const usage = new Map<string, number>()
  await Promise.all(
    [...byWindow].map(async ([since, ids]) => {
      const rows = await db
        .select({
          workspaceId: schema.usageEvents.workspaceId,
          total: sql<number>`coalesce(sum(${schema.usageEvents.qty}), 0)::int`,
        })
        .from(schema.usageEvents)
        .where(
          and(
            inArray(schema.usageEvents.workspaceId, ids),
            gte(schema.usageEvents.createdAt, new Date(since)),
          ),
        )
        .groupBy(schema.usageEvents.workspaceId)
      for (const r of rows) usage.set(r.workspaceId, r.total)
    }),
  )
  return usage
}

/**
 * Check whether the workspace can send another message.
 * quota = 0 means unlimited (enterprise).
 */
export async function checkQuota(workspaceId: string): Promise<QuotaCheck> {
  const sub = await getWorkspaceSubscription(workspaceId)
  const used = await getMonthUsage(workspaceId, sub.periodEnd)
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
