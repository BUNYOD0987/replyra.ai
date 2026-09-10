import { cn } from "@/lib/utils"

/** Шапка экрана кабинета: заголовок 30/800, подзаголовок 16, действия справа по нижнему краю. */
export default function PageHeader({
  title,
  subtitle,
  action,
  eyebrow,
  className,
}: {
  title: string
  subtitle?: string
  action?: React.ReactNode
  eyebrow?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between lg:mb-8",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        {eyebrow && (
          <div className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
            {eyebrow}
          </div>
        )}
        <h1 className="text-[26px] leading-tight font-extrabold tracking-[-0.025em] text-balance text-foreground md:text-[30px]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[15px] leading-normal text-foreground/75 md:text-base">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{action}</div>}
    </div>
  )
}
