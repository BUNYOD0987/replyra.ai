import { cn } from "@/lib/utils"
import { TrendingDown, TrendingUp } from "lucide-react"

/**
 * Показатель на панели: подпись, крупное моноширинное число, пояснение.
 *
 * Четыре плитки стоят сеткой 2×2 рядом с «Нужно ваше внимание» — справка
 * сбоку от дел, а не отчёт во всю ширину над ними.
 */
export default function KpiCard({
  label,
  value,
  unit,
  delta,
  deltaGoodWhenUp = true,
  insight,
}: {
  label: string
  value: string
  /** Единица измерения. Отдельно от числа: «2 мин» одной моноширинной
   *  строкой разъезжается — пробел в моноширинном шрифте шириной с цифру. */
  unit?: string
  delta?: number
  deltaGoodWhenUp?: boolean
  insight: string
}) {
  const up = (delta ?? 0) >= 0
  const good = up === deltaGoodWhenUp
  const TrendIcon = up ? TrendingUp : TrendingDown

  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-[20px] border bg-card p-5">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{label}</span>
        {delta !== undefined && (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] tabular-nums",
              good ? "text-link" : "text-destructive",
            )}
          >
            <TrendIcon className="size-3" aria-hidden="true" />
            {up ? "+" : "−"}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
      <span className="flex items-baseline gap-1">
        <span className="font-mono text-[28px] leading-tight font-medium tracking-[-0.02em] tabular-nums text-foreground">
          {value}
        </span>
        {unit && <span className="text-base font-medium text-muted-foreground">{unit}</span>}
      </span>
      <p className="text-[13px] leading-snug text-foreground/75">{insight}</p>
    </div>
  )
}
