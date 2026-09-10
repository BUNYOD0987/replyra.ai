import { cn } from "@/lib/utils"

export default function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-card flex flex-col items-center justify-center text-center py-16 px-6",
        className,
      )}
    >
      {icon && (
        <div className="h-14 w-14 rounded-2xl border border-border bg-accent/50 grid place-items-center text-muted-foreground mb-4 transition-colors hover:text-primary hover:border-foreground/30">
          {icon}
        </div>
      )}
      <h3 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">{title}</h3>
      {description && <p className="mt-2 text-sm text-muted-foreground max-w-sm">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}
