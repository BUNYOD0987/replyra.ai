"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { api } from "@/lib/api"
import { dayLabel } from "@/lib/trend"
import { cn } from "@/lib/utils"
import { useTranslations } from "next-intl"
import { useRef, useState, useTransition } from "react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

const RANGES = [7, 30, 90] as const
type Range = (typeof RANGES)[number]

export default function DashboardChart({
  initialData,
}: {
  initialData: { day: string; count: number }[]
}) {
  const t = useTranslations("dashboard.chart")
  const [range, setRange] = useState<Range>(30)
  const [data, setData] = useState(initialData)
  const [isPending, startTransition] = useTransition()
  const requestIdRef = useRef(0)

  function selectRange(days: Range) {
    const previousRange = range
    const requestId = ++requestIdRef.current
    setRange(days)
    if (days === 30) {
      setData(initialData)
      return
    }
    startTransition(async () => {
      const { data: res, error } = await api.metrics.trend.get({
        query: { days: String(days) },
      })
      if (requestIdRef.current !== requestId) return
      if (res) {
        setData(res.trend)
      } else if (error) {
        setRange(previousRange)
      }
    })
  }

  const chartData = data.map((d) => ({ ...d, label: dayLabel(d.day) }))
  const rangeLabel: Record<Range, string> = {
    7: t("d7"),
    30: t("d30"),
    90: t("d90"),
  }
  // Линия по нулям с одним всплеском в конце — красиво и бессодержательно.
  // Итог за период отвечает на вопрос, ради которого сюда смотрят, одним
  // числом; а когда за период не было ничего, честнее сказать это словами,
  // чем рисовать месяц нулей.
  const total = data.reduce((sum, d) => sum + d.count, 0)

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div className="flex items-baseline gap-2">
          <CardTitle className="text-base">{t("title")}</CardTitle>
          {total > 0 && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {t("totalInRange", { n: total, range: rangeLabel[range] })}
            </span>
          )}
        </div>
        <div className="flex rounded-lg border p-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => selectRange(r)}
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
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center gap-1 text-center">
            <p className="text-sm text-foreground">
              {t("emptyRange", { range: rangeLabel[range] })}
            </p>
            <p className="text-xs text-muted-foreground">{t("emptyHint")}</p>
          </div>
        ) : (
          <div className={cn("h-64 w-full", isPending && "opacity-60")}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                <defs>
                  <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={32}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: "calc(var(--radius) - 2px)",
                    color: "var(--popover-foreground)",
                    fontSize: 12,
                  }}
                  labelStyle={{ color: "var(--muted-foreground)" }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill="url(#trendFill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
