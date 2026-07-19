"use client"

import { cn } from "@/lib/utils"
import { TrendingDown, TrendingUp } from "lucide-react"
import { useTranslations } from "next-intl"
import { useMemo, useState } from "react"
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

/* Demo analytics. Numbers are illustrative (page carries a demo badge), but the
   shapes are generated deterministically so the SSR pass and the client render
   agree — no hydration flicker, no today-dependent labels. Colours come from the
   validated chart tokens in globals.css: gold (--chart-1) for the single-series
   trend, and the categorical trio (--chart-2/3/4) for the channel split. */

const RANGES = [7, 30, 90] as const
type Range = (typeof RANGES)[number]

// Fixed anchor keeps day labels stable across renders (never Date.now()).
const ANCHOR = new Date("2026-06-01T00:00:00Z")

function dayLabel(offset: number): string {
  const d = new Date(ANCHOR.getTime() + offset * 86_400_000)
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`
}

// Deterministic pseudo-noise — a stable fract(sin) hash, not Math.random.
function noise(i: number): number {
  const x = Math.sin(i * 12.9898) * 43_758.5453
  return x - Math.floor(x) - 0.5 // (-0.5, 0.5)
}

function trend(days: number): { label: string; count: number }[] {
  const base = 40
  const growth = 55 / days
  return Array.from({ length: days }, (_, i) => {
    const line = base + i * growth
    const weekly = Math.sin((i / 7) * Math.PI * 2) * base * 0.18
    const count = Math.max(4, Math.round(line + weekly + noise(i) * base * 0.5))
    return { label: dayLabel(i), count }
  })
}

function spark(seed: number, descending = false): { i: number; v: number }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const j = descending ? 11 - i : i
    return { i, v: 20 + j * 2 + Math.sin((j + seed) * 0.9) * 6 + noise(j + seed) * 5 }
  })
}

// Absolute total the channel ring splits — anchors the donut in a real number,
// not the tautological 100% sum of its own shares. Matches the chats KPI.
const TOTAL_CHATS = "2 481"

const CHANNELS = [
  { name: "Telegram", value: 62, color: "var(--chart-2)" },
  { name: "WhatsApp", value: 28, color: "var(--chart-3)" },
  { name: "Website", value: 10, color: "var(--chart-4)" },
]

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "calc(var(--radius) - 2px)",
  color: "var(--popover-foreground)",
  fontSize: 12,
  boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
} as const

function Sparkline({
  seed,
  id,
  descending = false,
}: {
  seed: number
  id: string
  descending?: boolean
}) {
  const data = useMemo(() => spark(seed, descending), [seed, descending])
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
          dataKey="v"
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
  direction = "up",
  positive = true,
  seed,
  id,
}: {
  label: string
  value: string
  delta: string
  /** Arrow + sparkline slope. */
  direction?: "up" | "down"
  /** Colour of the delta — decoupled from direction so a *falling* cost can
   *  read as green (good) rather than red. */
  positive?: boolean
  seed: number
  id: string
}) {
  const down = direction === "down"
  const TrendIcon = down ? TrendingDown : TrendingUp
  return (
    <div className="rounded-2xl border bg-card shadow-xs p-5 transition-transform duration-300 hover:-translate-y-0.5">
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">
            {value}
          </div>
          <div
            className={cn(
              "mt-1 flex items-center gap-1 text-xs tabular-nums",
              positive ? "text-success" : "text-destructive",
            )}
          >
            <TrendIcon className="size-3" /> {delta}
          </div>
        </div>
        <div className="w-24 shrink-0">
          <Sparkline seed={seed} id={id} descending={down} />
        </div>
      </div>
    </div>
  )
}

export default function AnalyticsCharts() {
  const t = useTranslations("analyticsB")
  const [range, setRange] = useState<Range>(30)
  const data = useMemo(() => trend(range), [range])

  const rangeLabel: Record<Range, string> = { 7: t("d7"), 30: t("d30"), 90: t("d90") }

  return (
    <div className="space-y-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile label={t("chats")} value={TOTAL_CHATS} delta="18%" seed={1} id="sp1" />
        <KpiTile label={t("leads")} value="342" delta="24%" seed={5} id="sp2" />
        <KpiTile label={t("conversion")} value="13.8%" delta="2.1%" seed={9} id="sp3" />
        {/* AI cost fell 7% — a decrease is good, so it stays green with a ▼. */}
        <KpiTile
          label={t("cost")}
          value="94k"
          delta="7%"
          direction="down"
          positive
          seed={13}
          id="sp4"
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
                  onClick={() => setRange(r)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs transition-colors",
                    r === range
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {rangeLabel[r]}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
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

        {/* Channel split */}
        <div className="rounded-2xl border bg-card shadow-xs p-6">
          <span className="text-sm font-medium text-foreground">{t("byChannel")}</span>
          <div className="relative mx-auto mt-2 h-44 w-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={CHANNELS}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={54}
                  outerRadius={80}
                  paddingAngle={3}
                  stroke="var(--card)"
                  strokeWidth={2}
                  animationDuration={700}
                >
                  {CHANNELS.map((c) => (
                    <Cell key={c.name} fill={c.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`${v}%`, n]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold tracking-tight text-foreground">
                {TOTAL_CHATS}
              </span>
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {t("total")}
              </span>
            </div>
          </div>
          {/* Direct labels satisfy the relief rule — channel magenta sits
              below 3:1 on the light card, so identity never rests on colour. */}
          <ul className="mt-4 space-y-2.5">
            {CHANNELS.map((c) => (
              <li key={c.name} className="flex items-center gap-2.5 text-sm">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: c.color }}
                  aria-hidden
                />
                <span className="text-foreground/80">{c.name}</span>
                <span className="ml-auto font-medium tabular-nums text-muted-foreground">
                  {c.value}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
