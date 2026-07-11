"use client";

import { useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Bot } from "lucide-react";

type AgentOption = { id: string; name: string };

export default function AgentWorkflowSelector({
  agents,
  currentId,
  label,
}: {
  agents: AgentOption[];
  currentId: string;
  label: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  function handleChange(id: string) {
    const next = new URLSearchParams(params.toString());
    next.set("agentId", id);
    startTransition(() => {
      router.push(`${pathname}?${next.toString()}`);
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-2 max-w-xs">
      <Bot className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="text-xs text-muted-foreground uppercase tracking-wider shrink-0">
        {label}
      </span>
      <Select value={currentId} onValueChange={handleChange}>
        <SelectTrigger className="h-9 flex-1">
          {pending ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
            </span>
          ) : (
            <SelectValue />
          )}
        </SelectTrigger>
        <SelectContent>
          {agents.map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
