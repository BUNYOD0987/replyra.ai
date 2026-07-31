import { cn } from "@/lib/utils"
import { TrendingDown, TrendingUp } from "lucide-react"

/**
 * Одна метрика в общей полосе — НЕ отдельная карточка.
 *
 * Раньше четыре метрики были четырьмя карточками с той же рамкой, радиусом и
 * тенью, что у графика, таблицы и чеклиста ниже. Семь одинаковых блоков на
 * экране означают, что глазу негде зацепиться: «средний ответ» весил столько
 * же, сколько вся таблица диалогов. Метрики — это шапка сводки, а не семь
 * равных сущностей, поэтому теперь это одна полоса с волосяными разделителями
 * (их рисует родитель через gap-px), а главным блоком стал график.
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
    <div className="flex flex-col gap-1 bg-card px-5 py-4">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{label}</span>
        {delta !== undefined && (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] tabular-nums",
              good ? "text-success" : "text-destructive",
            )}
          >
            <TrendIcon className="size-3" aria-hidden="true" />
            {up ? "+" : "−"}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
      <span className="flex items-baseline gap-1">
        <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
          {value}
        </span>
        {unit && <span className="text-sm font-medium text-muted-foreground">{unit}</span>}
      </span>
      <p className="text-[11px] leading-snug text-muted-foreground">{insight}</p>
    </div>
  )
}
