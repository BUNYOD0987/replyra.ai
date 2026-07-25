"use client"

import { api } from "@/lib/api"
import { type TrendPoint, dayLabel } from "@/lib/trend"
import { cn } from "@/lib/utils"
import { TrendingDown, TrendingUp } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useRef, useState, useTransition } from "react"
import {
  Area,
  AreaChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

/* Реальная аналитика (Д6#2): серия из /metrics/trend, KPI и каналы — из
   /metrics/overview. Дельта — по средним за день (вторая половина окна против
   первой), поэтому нечётное окно 7 дней не «инфлирует» рост. Активный range
   меняется ТОЛЬКО когда его данные пришли: пока фетч в полёте (или упал),
   подсвечен и отрисован прежний период — цифры никогда не живут под чужим
   ярлыком. 30 дней всегда берутся из серверного initialWindow, так что
   router.refresh() честно освежает и график.

   Окно распространяется на ВСЁ, что от него зависит: контакты, скорость
   ответа и разбивку по каналам. Иначе «90 дней» листало только график, а
   соседние плитки продолжали показывать неделю — и владелец сравнивал
   квартальный тренд с недельными цифрами. */

const RANGES = [7, 30, 90] as const
type Range = (typeof RANGES)[number]

export type { TrendPoint }
export type ChannelSlice = { channel: string; count: number }
export type AnalyticsKpis = {
  chats: number
  contacts: number
  activeAgents: number
  avgLatencySec: number | null
  deltas: { chats: number | null }
}

/** Дельта окна по средним за день. null — сравнивать не с чем. */
function windowDeltaPct(series: TrendPoint[]): number | null {
  if (series.length < 2) return null
  const mid = Math.floor(series.length / 2)
  const avgFirst = series.slice(0, mid).reduce((s, p) => s + p.count, 0) / mid
  const avgSecond = series.slice(mid).reduce((s, p) => s + p.count, 0) / (series.length - mid)
  if (avgFirst === 0) return null
  return Math.round(((avgSecond - avgFirst) / avgFirst) * 100)
}

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "calc(var(--radius) - 2px)",
  color: "var(--popover-foreground)",
  fontSize: 12,
  boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
} as const

function Sparkline({ data, id }: { data: TrendPoint[]; id: string }) {
  return (
    <ResponsiveContainer width="100%" height={40}>
      <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          type="monotone"
          dataKey="count"
          stroke="var(--chart-1)"
          strokeWidth={1.75}
          fill={`url(#${id})`}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

function KpiTile({
  label,
  value,
  delta,
  series,
  id,
}: {
  label: string
  value: string
  /** null/undefined — дельту не показываем (не с чем сравнить). */
  delta?: number | null
  series?: TrendPoint[]
  id?: string
}) {
  const up = (delta ?? 0) >= 0
  const TrendIcon = up ? TrendingUp : TrendingDown
  return (
    <div className="rounded-2xl border bg-card shadow-xs p-5 transition-transform duration-300 hover:-translate-y-0.5">
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">
            {value}
          </div>
          {delta != null && (
            <div
              className={cn(
                "mt-1 flex items-center gap-1 text-xs tabular-nums",
                up ? "text-success" : "text-destructive",
              )}
            >
              <TrendIcon className="size-3" /> {up ? "+" : "−"}
              {Math.abs(delta)}%
            </div>
          )}
        </div>
        {series && id && (
          <div className="w-24 shrink-0">
            <Sparkline data={series} id={id} />
          </div>
        )}
      </div>
    </div>
  )
}

export type TrendWindow = {
  trend: TrendPoint[]
  contacts: number
  avgLatencySec: number | null
  channels: ChannelSlice[]
}

export default function AnalyticsCharts({
  kpis,
  initialWindow,
}: {
  kpis: AnalyticsKpis
  initialWindow: TrendWindow
}) {
  const t = useTranslations("analyticsB")
  const td = useTranslations("dashboard")
  const tc = useTranslations("common")
  const format = useFormatter()
  const fmt = (n: number) => format.number(n)

  // Активный период и ЕГО серия меняются одним setState — рассинхрон
  // «ярлык 7 дней, данные 30» невозможен по построению.
  const [view, setView] = useState<{ range: Range; window: TrendWindow | null }>({
    range: 30,
    window: null, // null ⇒ серверный initialWindow (свежий после refresh)
  })
  const [pendingRange, setPendingRange] = useState<Range | null>(null)
  const [fetchError, setFetchError] = useState(false)
  const [isPending, startTransition] = useTransition()
  const requestIdRef = useRef(0)

  const win = view.window ?? initialWindow
  const series = win.trend
  const channels = win.channels
  const windowChats = series.reduce((s, p) => s + p.count, 0)
  const delta = windowDeltaPct(series)

  function selectRange(r: Range) {
    const requestId = ++requestIdRef.current
    setFetchError(false)
    if (r === 30) {
      setPendingRange(null)
      setView({ range: 30, window: null })
      return
    }
    setPendingRange(r)
    startTransition(async () => {
      try {
        const { data, error } = await api.metrics.trend.get({ query: { days: String(r) } })
        if (requestIdRef.current !== requestId) return
        if (error || !data) {
          setFetchError(true)
          return
        }
        setView({ range: r, window: data })
      } catch {
        if (requestIdRef.current === requestId) setFetchError(true)
      } finally {
        if (requestIdRef.current === requestId) setPendingRange(null)
      }
    })
  }

  /* Идентичность канала фиксирована токенами (globals.css: chart-2 = Telegram,
     chart-3 = WhatsApp, chart-4 = Website — «Never cycled»), а не позицией. */
  const CHANNEL_META: Record<string, { label: string; color: string }> = {
    // «web» — это диалоги из Playground, то есть проверки самого владельца, а
    // не клиенты. Отдельно от него — «widget», настоящий чат на сайте: раньше
    // он в разбивке не появлялся вовсе, а его место занимал Playground под
    // подписью «Виджет на сайте». Владелец видел собственные тесты вместо
    // клиентов и делал по ним выводы.
    web: { label: td("channels.web"), color: "var(--chart-5)" },
    widget: { label: td("channels.widget"), color: "var(--chart-4)" },
    telegram: { label: td("channels.telegram"), color: "var(--chart-2)" },
    instagram: { label: td("channels.instagram"), color: "var(--chart-1)" },
    whatsapp: { label: td("channels.whatsapp"), color: "var(--chart-3)" },
  }
  const totalByChannel = channels.reduce((s, c) => s + c.count, 0)
  const donut = channels
    .filter((c) => c.count > 0)
    .map((c) => ({
      name: CHANNEL_META[c.channel]?.label ?? c.channel,
      value: c.count,
      color: CHANNEL_META[c.channel]?.color ?? "var(--muted-foreground)",
    }))

  const chartData = series.map((p) => ({ ...p, label: dayLabel(p.day) }))
  const rangeLabel: Record<Range, string> = { 7: t("d7"), 30: t("d30"), 90: t("d90") }

  return (
    <div className="space-y-6">
      {/* KPI row — всё из /metrics/overview и текущей серии */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label={t("chats")}
          value={fmt(windowChats)}
          delta={delta}
          series={series}
          id="spChats"
        />
        <KpiTile label={t("contacts")} value={fmt(win.contacts)} />
        <KpiTile label={t("activeAgents")} value={fmt(kpis.activeAgents)} />
        <KpiTile
          label={t("avgLatency")}
          value={win.avgLatencySec == null ? "—" : `${win.avgLatencySec}s`}
        />
      </div>

      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-6">
        {/* Main trend */}
        <div className="rounded-2xl border bg-card shadow-xs p-6">
          <div className="mb-5 flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">{t("trend")}</span>
            <div className="flex rounded-lg border p-0.5">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => selectRange(r)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs transition-colors",
                    r === view.range
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                    r === pendingRange && "animate-pulse text-foreground",
                  )}
                >
                  {rangeLabel[r]}
                </button>
              ))}
            </div>
          </div>
          {fetchError && (
            <p role="alert" className="mb-3 text-xs text-destructive">
              {tc("loadError")}
            </p>
          )}
          <div className={cn("h-64 w-full transition-opacity", isPending && "opacity-60")}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                <defs>
                  <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.32} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={28}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelStyle={{ color: "var(--muted-foreground)" }}
                  cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  name={t("chats")}
                  stroke="var(--chart-1)"
                  strokeWidth={2.25}
                  fill="url(#trendFill)"
                  animationDuration={700}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Разбивка по каналам — за то же окно, что и всё остальное на
            странице; период подписан явно, чтобы это было видно без догадок. */}
        <div className="rounded-2xl border bg-card shadow-xs p-6">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-foreground">{t("byChannel")}</span>
            <span className="text-[11px] text-muted-foreground">{rangeLabel[view.range]}</span>
          </div>
          {donut.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">{t("noChannelData")}</p>
          ) : (
            <>
              <div className="relative mx-auto mt-2 h-44 w-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donut}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={54}
                      outerRadius={80}
                      paddingAngle={3}
                      stroke="var(--card)"
                      strokeWidth={2}
                      animationDuration={700}
                    >
                      {donut.map((c) => (
                        <Cell key={c.name} fill={c.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v, n) => [fmt(Number(v)), n]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold tracking-tight text-foreground">
                    {fmt(totalByChannel)}
                  </span>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {t("total")}
                  </span>
                </div>
              </div>
              {/* Прямые подписи: идентичность канала не держится на цвете. */}
              <ul className="mt-4 space-y-2.5">
                {donut.map((c) => (
                  <li key={c.name} className="flex items-center gap-2.5 text-sm">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: c.color }}
                      aria-hidden
                    />
                    <span className="text-foreground/80">{c.name}</span>
                    <span className="ml-auto font-medium tabular-nums text-muted-foreground">
                      {Math.round((c.value / totalByChannel) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
