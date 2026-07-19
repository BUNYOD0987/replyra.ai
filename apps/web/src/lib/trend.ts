export type TrendPoint = { day: string; count: number }

// Eden Treaty auto-revives date-like strings ("2026-07-11") into Date objects,
// so `day` may arrive as either a string or a Date. Normalize to "MM-DD".
// Единственная точка правды для DashboardChart и AnalyticsCharts.
export function dayLabel(day: string | Date): string {
  const d = day instanceof Date ? day : new Date(day)
  if (Number.isNaN(d.getTime())) return String(day).slice(5, 10)
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${mm}-${dd}`
}
