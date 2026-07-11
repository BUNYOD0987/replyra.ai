import { cn } from "@/lib/utils";

export default function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "card-glass flex flex-col items-center justify-center text-center py-16 px-6",
        className
      )}
    >
      {icon && (
        <div className="h-14 w-14 rounded-2xl border border-[var(--color-line)] bg-white/[0.03] grid place-items-center text-[var(--color-muted)] mb-4 transition-colors duration-300 hover:text-[var(--color-gold)] hover:border-primary/20">
          {icon}
        </div>
      )}
      <h3 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-silk)]">
        {title}
      </h3>
      {description && (
        <p className="mt-2 text-sm text-[var(--color-muted)] max-w-sm">
          {description}
        </p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
