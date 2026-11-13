/**
 * Фильтры списка лидов на странице CRM. Значения — те же, что понимает API
 * (apps/api: services/conversations, LEAD_CHANNELS и LEAD_PERIODS) — тест сверяет.
 */

export const LEAD_CHANNELS = ["telegram", "instagram", "whatsapp", "widget"] as const
export const LEAD_PERIODS = [7, 30, 90] as const
export const LEADS_PAGE = 50
/** Больше стольких строк на странице не показываем — дальше удобнее CSV. */
export const LEADS_MAX = 200

export type LeadFilters = { channel?: string; agentId?: string; days?: string }

/** Фильтры из адреса страницы: незнакомое отбрасывается, как и на сервере. */
export function parseLeadFilters(q: {
  source?: string
  agent?: string
  days?: string
}): LeadFilters {
  return {
    channel: (LEAD_CHANNELS as readonly string[]).includes(q.source ?? "") ? q.source : undefined,
    agentId: q.agent && q.agent.length <= 64 ? q.agent : undefined,
    days: (LEAD_PERIODS as readonly number[]).includes(Number(q.days)) ? q.days : undefined,
  }
}

/** Сколько строк показать: 50, по «Показать ещё» +50, но не больше 200. */
export function leadsLimit(more: string | undefined): number {
  const n = Math.max(0, Math.floor(Number(more) || 0))
  return Math.min(LEADS_MAX, LEADS_PAGE * (n + 1))
}

/** Адрес страницы с этими фильтрами — для «Показать ещё» и «Сбросить». */
export function leadsHref(f: LeadFilters, more = 0): string {
  const q = new URLSearchParams()
  if (f.channel) q.set("source", f.channel)
  if (f.agentId) q.set("agent", f.agentId)
  if (f.days) q.set("days", f.days)
  if (more > 0) q.set("more", String(more))
  const qs = q.toString()
  return qs ? `/app/crm?${qs}#leads` : "/app/crm#leads"
}
