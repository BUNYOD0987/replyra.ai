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
        "rounded-2xl border bg-card shadow-xs p-5 hover:-translate-y-0.5 transition-transform duration-300",
        className
      )}
    >
      <div className="flex items-start justify-between">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {icon && (
          <span className="text-muted-foreground">{icon}</span>
        )}
      </div>
      <div className="mt-2 text-2xl md:text-3xl font-bold text-foreground">
        {value}
      </div>
      {delta && (
        <div
          className={cn(
            "mt-1.5 text-xs flex items-center gap-1",
            up ? "text-success" : "text-destructive"
          )}
        >
          {up ? "▲" : "▼"} {delta}
        </div>
      )}
    </div>
  );
}
