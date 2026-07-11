import { cn } from "@/lib/utils";

export default function PageHeader({
  title,
  subtitle,
  action,
  eyebrow,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  eyebrow?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8",
        className
      )}
    >
      <div>
        {eyebrow && (
          <div className="eyebrow mb-2 text-[var(--color-gold)]">{eyebrow}</div>
        )}
        <h1 className="font-[var(--font-display)] text-2xl md:text-3xl font-bold tracking-tight text-[var(--color-silk)]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-sm text-[var(--color-muted)]">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
