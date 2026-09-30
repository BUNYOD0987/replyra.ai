"use client"

import { api } from "@/lib/api"
import { type TrendPoint, dayLabel } from "@/lib/trend"
import { cn } from "@/lib/utils"
import { TrendingDown, TrendingUp } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useRef, useState, useTransition } from "react"
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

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
    <div className="rounded-[20px] border bg-card p-5">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <div className="mt-1.5 flex items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[28px] leading-tight font-medium tracking-[-0.02em] tabular-nums text-foreground">
            {value}
          </div>
          {delta != null && (
            <div
              className={cn(
                "mt-1 flex items-center gap-1 text-xs tabular-nums",
                up ? "text-link" : "text-destructive",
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
  const locale = useLocale()
  // Числа — как на лендинге и в оплатах: ru/uz — «2,2» и «1 234», en —
  // «2.2» и «1,234». Не format.number(): в Chrome нет данных узбекской
  // локали, и Intl("uz") там печатает по-английски «2.2», а сервер (Node) —
  // «2,2»; у ru и uz правила чисел совпадают.
  const nf = new Intl.NumberFormat(locale === "en" ? "en-US" : "ru-RU")
  const fmt = (n: number) => nf.format(n)
  const months = t("monthsShort").split(",")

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
    // клиентов и делал по ним выводы. Теперь API не считает песочницу ни в
    // «Чатах», ни в разбивке (services/metrics.ts); подпись осталась на случай
    // старого API во время раздельной выкатки.
    web: { label: td("channels.web"), color: "var(--chart-5)" },
    widget: { label: td("channels.widget"), color: "var(--chart-4)" },
    telegram: { label: td("channels.telegram"), color: "var(--chart-2)" },
    instagram: { label: td("channels.instagram"), color: "var(--chart-1)" },
    whatsapp: { label: td("channels.whatsapp"), color: "var(--chart-3)" },
  }
  const totalByChannel = channels.reduce((s, c) => s + c.count, 0)
  const bars = channels
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count)
    .map((c) => ({
      name: CHANNEL_META[c.channel]?.label ?? c.channel,
      value: c.count,
      color: CHANNEL_META[c.channel]?.color ?? "var(--muted-foreground)",
    }))

  const maxByChannel = Math.max(1, ...bars.map((c) => c.value))
  const chartData = series.map((p) => ({
    ...p,
    label: dayLabel(p.day, ({ day, month }) =>
      t("dayMonth", { day: String(day), month: months[month] ?? "" }),
    ),
  }))
  const rangeLabel: Record<Range, string> = { 7: t("d7"), 30: t("d30"), 90: t("d90") }

  return (
    <div className="flex flex-col gap-5">
      {/* KPI row — всё из /metrics/overview и текущей серии */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
          value={
            win.avgLatencySec == null
              ? "—"
              : win.avgLatencySec < 60
                ? `${fmt(win.avgLatencySec)} ${td("units.sec")}`
                : `${fmt(Math.round(win.avgLatencySec / 60))} ${td("units.min")}`
          }
        />
      </div>

      {/* Main trend */}
      <div className="rounded-[20px] border bg-card p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("trend")}</h2>
          <fieldset
            aria-label={t("trend")}
            className="min-w-0 flex gap-0.5 rounded-full border bg-background/60 p-1"
          >
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={r === view.range}
                onClick={() => selectRange(r)}
                className={cn(
                  "h-9 rounded-full px-3.5 text-[13px] font-bold whitespace-nowrap transition-colors",
                  r === view.range
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                  r === pendingRange && "animate-pulse text-foreground",
                )}
              >
                {rangeLabel[r]}
              </button>
            ))}
          </fieldset>
        </div>
        {fetchError && (
          <p role="alert" className="mb-3 text-sm font-medium text-destructive">
            {tc("loadError")}
          </p>
        )}
        <div className={cn("h-64 w-full transition-opacity", isPending && "opacity-60")}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="label"
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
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
                strokeWidth={2}
                fill="url(#trendFill)"
                animationDuration={700}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Разбивка по каналам — за то же окно, что и всё остальное на
          странице. Полосы, а не бублик: каналов два-три, и длину полосы
          глаз сравнивает точнее угла. Подписи прямые — канал узнаётся не
          по цвету. */}
      <div className="rounded-[20px] border bg-card p-5 sm:p-6">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("byChannel")}</h2>
          <span className="text-[13px] text-muted-foreground">{rangeLabel[view.range]}</span>
        </div>
        {bars.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noChannelData")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {bars.map((c) => (
              <li
                key={c.name}
                className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]"
                title={`${c.name}: ${fmt(c.value)} (${Math.round((c.value / totalByChannel) * 100)}%)`}
              >
                <span className="truncate text-[15px] font-bold text-foreground">{c.name}</span>
                <span className="flex items-center gap-2.5">
                  <span
                    className="h-5 rounded-r-[4px]"
                    style={{
                      width: `${Math.max(2, (c.value / maxByChannel) * 85)}%`,
                      background: c.color,
                    }}
                    aria-hidden
                  />
                  <span className="font-mono text-sm text-foreground/80 tabular-nums">
                    {fmt(c.value)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
