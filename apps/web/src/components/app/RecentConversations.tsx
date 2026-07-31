import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Link } from "@/i18n/routing"
import { ArrowRight } from "lucide-react"

type Item = {
  id: string
  contactName: string | null
  channel: string
  agentName: string
  status: string
  lastMessageAt: string
}

export default function RecentConversations({
  title,
  viewAllLabel,
  emptyLabel,
  columns,
  channelLabels,
  statusLabels,
  items,
  formatTime,
}: {
  title: string
  viewAllLabel: string
  emptyLabel: string
  columns: { contact: string; channel: string; agent: string; status: string; time: string }
  /** Каналы и статусы приходят из БД сырыми id («widget», «active») —
   *  без словаря владелец видел их латиницей посреди русского интерфейса. */
  channelLabels: Record<string, string>
  statusLabels: Record<string, string>
  items: Item[]
  formatTime: (iso: string) => string
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-base">{title}</CardTitle>
        <Link
          href="/app/conversations"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {viewAllLabel} <ArrowRight className="size-3" />
        </Link>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{columns.contact}</TableHead>
                <TableHead>{columns.channel}</TableHead>
                <TableHead className="hidden sm:table-cell">{columns.agent}</TableHead>
                <TableHead className="hidden sm:table-cell">{columns.status}</TableHead>
                <TableHead className="text-right">{columns.time}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.contactName ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{channelLabels[c.channel] ?? c.channel}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {c.agentName}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {/* «У оператора» красился как «Закрыт» — приглушённым
                        серым. Это две противоположные вещи: закрытый диалог не
                        требует ничего, перехваченный ждёт ответа человека, а
                        подзаголовок страницы обещает показать «где нужно ваше
                        внимание». */}
                    <Badge
                      variant="outline"
                      className={
                        c.status === "active"
                          ? "text-success"
                          : c.status === "handoff"
                            ? "text-warning"
                            : "text-muted-foreground"
                      }
                    >
                      {statusLabels[c.status] ?? c.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">
                    {formatTime(c.lastMessageAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
