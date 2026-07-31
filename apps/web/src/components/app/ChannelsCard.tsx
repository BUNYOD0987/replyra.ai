import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export default function ChannelsCard({
  title,
  emptyLabel,
  channels,
  labels,
}: {
  title: string
  emptyLabel: string
  channels: { channel: string; count: number }[]
  labels: Record<string, string>
}) {
  const total = channels.reduce((s, c) => s + c.count, 0)

  return (
    // Тише графика намеренно: это боковая сводка, а не второй главный блок.
    // С одинаковой тенью и плотностью фона они спорили за внимание поровну.
    <Card className="gap-4 bg-card/60 py-5 shadow-none">
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          <div className="space-y-3">
            {channels.map((c) => {
              const pct = Math.round((c.count / total) * 100)
              return (
                <div key={c.channel}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span>{labels[c.channel] ?? c.channel}</span>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {c.count} · {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-accent">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
