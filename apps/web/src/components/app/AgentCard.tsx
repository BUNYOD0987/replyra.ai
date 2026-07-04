"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { Link } from "@/i18n/routing";
import type { Agent } from "@linza/db/schema";
import { Bot, Globe, Trash2, Play, Pause, Pencil, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";

export default function AgentCard({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function toggleStatus() {
    setBusy(true);
    const next = agent.status === "active" ? "paused" : "active";
    await fetch(`/api/agents/${agent.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    router.refresh();
    setBusy(false);
  }

  async function onDelete() {
    if (!confirm(`${agent.name} — o'chirilsinmi?`)) return;
    setBusy(true);
    await fetch(`/api/agents/${agent.id}`, { method: "DELETE" });
    router.refresh();
    setBusy(false);
  }

  const isActive = agent.status === "active";

  return (
    <div className="card-pro rounded-2xl p-6 hover:-translate-y-1 transition-transform duration-300">
      <div className="flex items-start justify-between mb-4">
        <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] grid place-items-center">
          <Bot className="h-5 w-5 text-[var(--color-gold)]" />
        </div>
        <span
          className={cn(
            "text-[11px] px-2.5 py-1 rounded-full",
            isActive ? "bg-[#3ddc84]/10 text-[#3ddc84]" : "bg-[var(--color-muted)]/10 text-[var(--color-muted)]"
          )}
        >
          {t(`status.${agent.status}`)}
        </span>
      </div>

      <h3 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-silk)]">
        {agent.name}
      </h3>
      <div className="mt-2 space-y-1 text-sm text-[var(--color-muted)]">
        <div className="flex items-center gap-2">
          <Globe className="h-3.5 w-3.5" /> {agent.language} · {t(`fields.tone${agent.tone.charAt(0).toUpperCase()}${agent.tone.slice(1)}` as never)}
        </div>
      </div>

      {/* Actions */}
      <div className="mt-5 flex items-center gap-2">
        <Link
          href={`/app/agents/${agent.id}/playground`}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/5 border border-[var(--color-line)] px-3 py-2 text-xs text-[var(--color-silk)] hover:bg-white/10 transition-colors"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Playground
        </Link>
        <Link
          href={`/app/agents/${agent.id}/edit`}
          className="inline-flex items-center justify-center rounded-lg border border-[var(--color-line)] px-2.5 py-2 text-[var(--color-muted)] hover:text-[var(--color-silk)] transition-colors"
          title={t("title")}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Link>
        <button
          onClick={toggleStatus}
          disabled={busy}
          title={isActive ? "Pause" : "Activate"}
          className="inline-flex items-center justify-center rounded-lg border border-[var(--color-line)] px-2.5 py-2 text-[var(--color-muted)] hover:text-[var(--color-gold)] transition-colors disabled:opacity-50"
        >
          {isActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          onClick={onDelete}
          disabled={busy}
          title={t("delete" as never) || "Delete"}
          className="inline-flex items-center justify-center rounded-lg border border-[var(--color-line)] px-2.5 py-2 text-[var(--color-muted)] hover:text-[#ff6b6b] transition-colors disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
