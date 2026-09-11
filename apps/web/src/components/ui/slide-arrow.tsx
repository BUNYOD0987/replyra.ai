import { cn } from "@/lib/utils"
import { ArrowRight } from "lucide-react"

/**
 * Стрелка уезжает вправо, новая въезжает слева — slide-arrow из Amicro (MIT),
 * переписанный на CSS: тянуть на лендинг Motion ради стрелки дороже 20 строк
 * стилей. Родитель ставит `group/cta`.
 */
export function SlideArrow({ className }: { className?: string }) {
  const arrow =
    "size-[18px] transition-transform duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none"
  return (
    <span
      aria-hidden
      className={cn("relative inline-flex size-[18px] shrink-0 overflow-hidden", className)}
    >
      <ArrowRight
        className={cn(
          arrow,
          "group-hover/cta:translate-x-[140%] group-focus-visible/cta:translate-x-[140%]",
        )}
      />
      <ArrowRight
        className={cn(
          arrow,
          "absolute inset-0 -translate-x-[140%] group-hover/cta:translate-x-0 group-focus-visible/cta:translate-x-0",
        )}
      />
    </span>
  )
}
