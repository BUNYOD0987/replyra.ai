"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function KpiCard({
  label,
  value,
  delta,
  deltaGoodWhenUp = true,
  series,
  icon,
}: {
  label: string;
  value: string;
  delta?: number;
  deltaGoodWhenUp?: boolean;
  series?: number[];
  icon?: React.ReactNode;
}) {
  const up = (delta ?? 0) >= 0;
  const good = up === deltaGoodWhenUp;
  const data = (series ?? []).map((v, i) => ({ i, v }));
  const gradId = `spark-${label.replace(/\s+/g, "-")}`;

  return (
    <Card variant="glass" className="gap-0 p-5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {icon && <span className="text-muted-foreground">{icon}</span>}
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="font-[var(--font-display)] text-3xl font-bold text-foreground">
          {value}
        </div>
        {data.length > 1 && (
          <div className="h-10 w-24">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-gold)" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="var(--color-gold)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="v"
                  stroke="var(--color-gold)"
                  strokeWidth={1.5}
                  fill={`url(#${gradId})`}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
      {delta !== undefined && (
        <div
          className={cn(
            "mt-1.5 flex items-center gap-1 text-xs",
            good ? "text-success" : "text-destructive",
          )}
        >
          {up ? "▲" : "▼"} {Math.abs(delta)}%
        </div>
      )}
    </Card>
  );
}
