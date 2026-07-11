import { TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function KpiCard({
  label,
  value,
  delta,
  deltaGoodWhenUp = true,
  insight,
}: {
  label: string;
  value: string;
  delta?: number;
  deltaGoodWhenUp?: boolean;
  insight: string;
}) {
  const up = (delta ?? 0) >= 0;
  const good = up === deltaGoodWhenUp;
  const TrendIcon = up ? TrendingUp : TrendingDown;

  return (
    <Card className="gap-2 py-5">
      <CardHeader className="relative">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="font-mono text-3xl font-semibold tabular-nums">
          {value}
        </CardTitle>
        {delta !== undefined && (
          <Badge
            variant="outline"
            className={cn(
              "absolute right-6 top-0 gap-1 font-mono text-xs tabular-nums",
              good ? "text-success" : "text-destructive",
            )}
          >
            <TrendIcon className="size-3" />
            {up ? "+" : "−"}
            {Math.abs(delta)}%
          </Badge>
        )}
      </CardHeader>
      <CardFooter>
        <p className="text-xs text-muted-foreground">{insight}</p>
      </CardFooter>
    </Card>
  );
}
