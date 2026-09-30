import { cn } from "@/lib/utils"
import { Bot, FileText, FileX, MessageSquareText } from "lucide-react"

/** failed — документ не разобрался: своя иконка, чтобы не слиться с «загружен». */
type Item = { type: string; label: string; at: string; channel?: string; failed?: boolean }

const ICON = {
  agentCreated: Bot,
  docUploaded: FileText,
  conversationStarted: MessageSquareText,
} as const

/** «Недавняя активность»: что происходило без владельца — строка, иконка, время. */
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
    <section className="rounded-[20px] border bg-card px-5 pt-5 pb-2 sm:px-6">
      <h2 className="pb-3 text-lg font-extrabold tracking-[-0.02em]">{title}</h2>
      {items.length === 0 ? (
        <p className="border-t py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul>
          {items.map((a, i) => {
            const Icon = a.failed ? FileX : (ICON[a.type as keyof typeof ICON] ?? MessageSquareText)
            return (
              <li key={`${a.type}-${a.at}-${i}`} className="flex items-center gap-3 border-t py-3">
                <Icon
                  className={cn(
                    "size-[17px] shrink-0",
                    a.failed ? "text-destructive" : "text-muted-foreground",
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-sm">{render(a)}</span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  {formatTime(a.at)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
