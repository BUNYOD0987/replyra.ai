"use client"

import { cn } from "@/lib/utils"
import { useTranslations } from "next-intl"
import { useState } from "react"
import UserDetailDialog from "./UserDetailDialog"
import { PLAN_IDS, type PlanId, type Workspace } from "./admin-types"

const nf = new Intl.NumberFormat("ru-RU")

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`
}

const CHANNEL_BADGES: Array<{ key: keyof Workspace["channels"]; label: string }> = [
  { key: "telegram", label: "TG" },
  { key: "instagram", label: "IG" },
  { key: "whatsapp", label: "WA" },
  { key: "bitrix24", label: "B24" },
  { key: "amocrm", label: "amo" },
]

/**
 * Презентационная таблица рабочих пространств. Данные приходят через props.
 * canEditPlan=true — тариф редактируется select'ом (developer-консоль);
 * false — тариф показывается текстом только для чтения (support-консоль).
 */
export default function WorkspacesTab({
  rows,
  canEditPlan,
  canModerate = false,
  onChangePlan,
  savingId,
  rowError,
}: {
  rows: Workspace[]
  canEditPlan: boolean
  /** Бан и удаление. Отдельно от canEditPlan: это куда более тяжёлое право,
   * и сваливать их в один флаг значит однажды выдать оба вместе по ошибке. */
  canModerate?: boolean
  onChangePlan?: (id: string, plan: PlanId) => void
  savingId?: string | null
  rowError?: string | null
}) {
  const t = useTranslations("adminB")
  const [selectedId, setSelectedId] = useState<string | null>(null)

  return (
    <div className="rounded-[20px] border bg-card">
      <div className="border-b px-6 py-4">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
          {t("clients")}
        </h2>
      </div>
      {rows.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-6 py-3 font-medium">{t("owner")}</th>
                <th className="px-4 py-3 font-medium">{t("channels")}</th>
                <th className="px-4 py-3 font-medium">{t("agents")}</th>
                <th className="px-4 py-3 font-medium">{t("conversations")}</th>
                <th className="px-4 py-3 font-medium">{t("kb")}</th>
                <th className="px-4 py-3 font-medium">{t("usage")}</th>
                <th className="px-4 py-3 font-medium">{t("created")}</th>
                <th className="px-4 py-3 font-medium">{t("plan")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id} className="border-b last:border-0 hover:bg-accent/40">
                  <td className="px-6 py-3">
                    <button
                      type="button"
                      onClick={() => setSelectedId(w.id)}
                      title={t("details")}
                      className="text-left font-medium text-foreground hover:text-link hover:underline"
                    >
                      {w.ownerName ?? w.name}{" "}
                      <span aria-hidden className="text-muted-foreground">
                        ›
                      </span>
                    </button>
                    <div className="text-xs text-muted-foreground">{w.ownerEmail ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      {CHANNEL_BADGES.filter(({ key }) => w.channels[key]).map(({ key, label }) => (
                        <span
                          key={key}
                          className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary"
                        >
                          {label}
                        </span>
                      ))}
                      {CHANNEL_BADGES.every(({ key }) => !w.channels[key]) && (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{w.agents}</td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {w.conversations}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {w.knowledgeSources}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {nf.format(w.usedMessages)} /{" "}
                    {w.messageQuota === 0 ? "∞" : nf.format(w.messageQuota)}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {fmtDate(w.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    {canEditPlan ? (
                      <>
                        <select
                          value={w.plan}
                          disabled={savingId === w.id}
                          onChange={(e) => onChangePlan?.(w.id, e.target.value as PlanId)}
                          aria-label={t("changePlan")}
                          className={cn(
                            "h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50",
                            savingId === w.id && "opacity-50",
                            rowError === w.id && "border-destructive",
                          )}
                        >
                          {PLAN_IDS.map((p) => (
                            <option key={p} value={p} className="capitalize">
                              {p}
                            </option>
                          ))}
                        </select>
                        {rowError === w.id && (
                          <span className="ml-2 text-xs text-destructive">{t("planErr")}</span>
                        )}
                      </>
                    ) : (
                      <span className="capitalize">{w.plan}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <UserDetailDialog
        workspaceId={selectedId}
        canModerate={canModerate}
        onClose={() => setSelectedId(null)}
      />
    </div>
  )
}
