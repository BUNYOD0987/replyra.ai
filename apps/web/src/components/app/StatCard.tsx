import { cn } from "@/lib/utils";

export default function StatCard({
  label,
  value,
  delta,
  up = true,
  icon,
  className,
}: {
  label: string;
  value: string;
  delta?: string;
  up?: boolean;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "card-pro rounded-2xl p-5 hover:-translate-y-0.5 transition-transform duration-300",
        className
      )}
    >
      <div className="flex items-start justify-between">
        <span className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
          {label}
        </span>
        {icon && (
          <span className="text-[var(--color-muted)]">{icon}</span>
        )}
      </div>
      <div className="mt-2 font-[var(--font-display)] text-2xl md:text-3xl font-bold text-[var(--color-silk)]">
        {value}
      </div>
      {delta && (
        <div
          className={cn(
            "mt-1.5 text-xs flex items-center gap-1",
            up ? "text-[#3ddc84]" : "text-[#ff6b6b]"
          )}
        >
          {up ? "▲" : "▼"} {delta}
        </div>
      )}
    </div>
  );
}
