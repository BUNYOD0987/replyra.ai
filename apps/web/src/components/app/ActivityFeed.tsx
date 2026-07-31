import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

type Item = { type: string; label: string; at: string; channel?: string }

export default function ActivityFeed({
  title,
  emptyLabel,
  items,
  render,
  formatTime,
}: {
  title: string
  emptyLabel: string
  items: Item[]
  render: (item: Item) => string
  formatTime: (iso: string) => string
}) {
  return (
    // См. ChannelsCard: боковая колонка отступает по контрасту, чтобы график
    // читался как главный блок сводки.
    <Card className="gap-4 bg-card/60 py-5 shadow-none">
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          <div className="space-y-1">
            {items.map((a, i) => (
              <div
                key={`${a.type}-${a.at}-${i}`}
                className="-mx-2 flex items-baseline gap-2.5 rounded-lg border-b border-border px-2 py-2 transition-colors last:border-0 hover:bg-accent/50"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 translate-y-[-2px] rounded-full ${
                    a.type === "conversationStarted" ? "bg-chart-2" : "bg-primary"
                  }`}
                />
                <span className="min-w-0 flex-1 truncate text-[13px]">{render(a)}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {formatTime(a.at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
