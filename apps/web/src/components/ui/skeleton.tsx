import { cn } from "@/lib/utils"
import type * as React from "react"

/**
 * Заливка от --foreground, а не --muted.
 *
 * Было `bg-muted/50`: в светлой теме это #f5f5f5 под 50% на белой карточке —
 * разница с фоном меньше процента, каркас физически невидим. Первый же
 * скриншот загрузки панели показал четыре пустые белые ячейки вместо полосок.
 * Полупрозрачный foreground держит одинаковый контраст в обеих темах и не
 * зависит от того, на какой поверхности лежит скелетон.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-foreground/10", className)}
      {...props}
    />
  )
}

export { Skeleton }
