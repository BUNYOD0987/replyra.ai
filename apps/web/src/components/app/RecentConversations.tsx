import { Link } from "@/i18n/routing";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Item = {
  id: string;
  contactName: string | null;
  channel: string;
  agentName: string;
  status: string;
  lastMessageAt: string;
};

export default function RecentConversations({
  title,
  viewAllLabel,
  emptyLabel,
  columns,
  items,
  formatTime,
}: {
  title: string;
  viewAllLabel: string;
  emptyLabel: string;
  columns: { contact: string; channel: string; agent: string; status: string; time: string };
  items: Item[];
  formatTime: (iso: string) => string;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-base">{title}</CardTitle>
        <Link
          href="/app/conversations"
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          {viewAllLabel} →
        </Link>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </p>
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
                  <TableCell className="font-medium">
                    {c.contactName ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="capitalize">
                      {c.channel}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {c.agentName}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge
                      variant="outline"
                      className={
                        c.status === "active" ? "text-success" : "text-muted-foreground"
                      }
                    >
                      {c.status}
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
  );
}
