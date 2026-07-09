import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Item = { type: string; label: string; at: string; channel?: string };

export default function ActivityFeed({
  title,
  emptyLabel,
  items,
  render,
  formatTime,
}: {
  title: string;
  emptyLabel: string;
  items: Item[];
  render: (item: Item) => string;
  formatTime: (iso: string) => string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </p>
        ) : (
          <div className="space-y-1">
            {items.map((a, i) => (
              <div
                key={`${a.type}-${a.at}-${i}`}
                className="flex items-center gap-4 border-b border-border py-3 last:border-0"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    a.type === "conversationStarted" ? "bg-secondary" : "bg-primary"
                  }`}
                />
                <span className="flex-1 text-sm text-foreground/90">
                  {render(a)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatTime(a.at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
