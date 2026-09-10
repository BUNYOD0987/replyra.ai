"use client"

import { cn } from "@/lib/utils"
import { Activity, Building2, MessagesSquare, Users, Wallet } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import AdminsCard from "./admin/AdminsCard"
import QueuesExplorer from "./admin/QueuesExplorer"
import QueuesHealthCard from "./admin/QueuesHealthCard"
import SalesCard from "./admin/SalesCard"
import SupportTab from "./admin/SupportTab"
import WorkspacesTab from "./admin/WorkspacesTab"
import type {
  AuditEntry,
  CrmConnection,
  Overview,
  Payment,
  PlanId,
  PlatformErr,
  SupportMsg,
  Workspace,
} from "./admin/admin-types"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

// Коды действий журнала → ключи человеческих подписей (adminB.auditActions.*).
const AUDIT_LABEL: Record<string, string> = {
  "admin.plan.change": "planChange",
  "crm.bitrix24.connect": "b24Connect",
  "crm.bitrix24.disconnect": "b24Disconnect",
  "crm.amocrm.connect": "amoConnect",
  "crm.amocrm.disconnect": "amoDisconnect",
  "workflow.enabled": "wfOn",
  "workflow.disabled": "wfOff",
}

/** Читаемая деталь события из payload — тариф, портал, аккаунт. */
function auditDetail(payloadJson: string | null): string {
  if (!payloadJson) return ""
  try {
    const p = JSON.parse(payloadJson) as Record<string, string>
    return p.plan ?? p.portal ?? p.account ?? ""
  } catch {
    return ""
  }
}

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { credentials: "include" })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

const nf = new Intl.NumberFormat("ru-RU")

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`
}

export default function AdminPanel() {
  const t = useTranslations("adminB")
  const [overview, setOverview] = useState<Overview | null>(null)
  const [rows, setRows] = useState<Workspace[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [crm, setCrm] = useState<CrmConnection[]>([])
  const [support, setSupport] = useState<SupportMsg[]>([])
  const [errors, setErrors] = useState<PlatformErr[]>([])
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null)
  const [replyingId, setReplyingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [rowError, setRowError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      getJSON<Overview>("/admin/overview"),
      getJSON<Workspace[]>("/admin/workspaces"),
      getJSON<Payment[]>("/admin/payments"),
      getJSON<AuditEntry[]>("/admin/audit"),
      getJSON<{ connections: CrmConnection[] }>("/admin/crm"),
      getJSON<SupportMsg[]>("/admin/support"),
      getJSON<PlatformErr[]>("/admin/errors"),
    ])
      .then(([o, w, p, a, c, s, e]) => {
        setOverview(o)
        setRows(w)
        setPayments(p)
        setAudit(a)
        setCrm(c.connections)
        setSupport(s)
        setErrors(e)
      })
      .catch(() => setLoadError(true))
  }, [])

  async function changePlan(id: string, plan: PlanId) {
    setSavingId(id)
    setRowError(null)
    const prev = rows
    // Optimistic: reflect the change immediately, revert if the API rejects.
    setRows((r) => r.map((w) => (w.id === id ? { ...w, plan } : w)))
    try {
      const res = await fetch(`${API}/admin/workspaces/${id}/plan`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      })
      if (!res.ok) throw new Error(String(res.status))
    } catch {
      setRows(prev)
      setRowError(id)
    } finally {
      setSavingId(null)
    }
  }

  async function markRead(id: string) {
    setSupport((s) => s.map((m) => (m.id === id ? { ...m, status: "read" } : m)))
    await fetch(`${API}/admin/support/${id}/read`, {
      method: "POST",
      credentials: "include",
    }).catch(() => {})
  }

  async function sendReply(id: string) {
    const text = (replyDrafts[id] ?? "").trim()
    if (!text) return
    setReplyingId(id)
    try {
      const res = await fetch(`${API}/admin/support/${id}/reply`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
      if (!res.ok) throw new Error(String(res.status))
      setSupport((s) => s.map((m) => (m.id === id ? { ...m, reply: text, status: "replied" } : m)))
      setReplyDrafts((d) => ({ ...d, [id]: "" }))
      setReplyOpenId(null)
    } catch {
      // черновик остаётся в поле — можно повторить отправку
    } finally {
      setReplyingId(null)
    }
  }

  if (loadError) {
    return <p className="text-sm text-muted-foreground">{t("noAccess")}</p>
  }

  const cards = [
    { key: "workspaces", icon: Building2, value: overview?.totals.workspaces },
    { key: "users", icon: Users, value: overview?.totals.users },
    { key: "conversations", icon: MessagesSquare, value: overview?.totals.conversations },
    { key: "messages", icon: Activity, value: overview?.totals.messages },
    { key: "mrr", icon: Wallet, value: overview ? `${nf.format(overview.mrrUZS)}` : undefined },
  ] as const

  return (
    <div className="flex flex-col gap-5">
      {/* Global rollup */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {cards.map(({ key, icon: Icon, value }) => (
          <div key={key} className="rounded-[20px] border bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="min-w-0 truncate text-[13px] text-muted-foreground">{t(key)}</span>
              <Icon className="size-4 shrink-0 text-muted-foreground" />
            </div>
            <div className="mt-1.5 font-mono text-[26px] leading-tight font-medium tracking-[-0.02em] text-foreground tabular-nums">
              {value ?? "…"}
            </div>
          </div>
        ))}
      </div>

      {/* Продажи — сразу под цифрами: заявка на тариф — это деньги и человек,
          который ждёт ответа. Внизу, под таблицей из сотни клиентов и журналом
          ошибок, её было не найти. */}
      <SalesCard />

      {/* Обращения владельцев — «написать разработчику» из настроек */}
      <SupportTab
        items={support}
        replyDrafts={replyDrafts}
        setReplyDrafts={setReplyDrafts}
        replyOpenId={replyOpenId}
        setReplyOpenId={setReplyOpenId}
        replyingId={replyingId}
        onMarkRead={markRead}
        onReply={sendReply}
      />

      {/* Clients */}
      <WorkspacesTab
        rows={rows}
        canEditPlan
        canModerate
        onChangePlan={changePlan}
        savingId={savingId}
        rowError={rowError}
      />

      {/* Payments feed — every provider webhook lands here */}
      <div className="rounded-[20px] border bg-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {t("paymentsTitle")}
          </h2>
        </div>
        {payments.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">
            {t("paymentsEmpty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-6 py-3 font-medium">{t("created")}</th>
                  <th className="px-4 py-3 font-medium">{t("owner")}</th>
                  <th className="px-4 py-3 font-medium">{t("provider")}</th>
                  <th className="px-4 py-3 font-medium">{t("amount")}</th>
                  <th className="px-4 py-3 font-medium">{t("payStatusCol")}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b last:border-0 hover:bg-accent/40">
                    <td className="px-6 py-3 tabular-nums text-muted-foreground">
                      {fmtDate(p.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-foreground">{p.workspaceName ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{p.ownerEmail ?? ""}</div>
                    </td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">{p.provider}</td>
                    <td className="px-4 py-3 tabular-nums text-foreground">
                      {nf.format(Math.round(p.amount / 100))}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "text-xs font-medium",
                          p.status === "performed"
                            ? "text-success"
                            : p.status === "cancelled"
                              ? "text-destructive"
                              : "text-muted-foreground",
                        )}
                      >
                        {t(`payStatus.${p.status}` as Parameters<typeof t>[0])}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CRM connections — every portal/account linked on the platform */}
      <div className="rounded-[20px] border bg-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {t("crmTitle")}
          </h2>
        </div>
        {crm.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">{t("crmEmpty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-6 py-3 font-medium">{t("owner")}</th>
                  <th className="px-4 py-3 font-medium">{t("crmSystem")}</th>
                  <th className="px-4 py-3 font-medium">{t("crmAddress")}</th>
                  <th className="px-4 py-3 font-medium">{t("payStatusCol")}</th>
                  <th className="px-4 py-3 font-medium">{t("created")}</th>
                </tr>
              </thead>
              <tbody>
                {crm.map((c, i) => (
                  <tr
                    key={`${c.system}-${c.address}-${i}`}
                    className="border-b last:border-0 hover:bg-accent/40"
                  >
                    <td className="px-6 py-3">
                      <div className="text-foreground">{c.workspaceName ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{c.ownerEmail ?? ""}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                        {c.system === "bitrix24" ? "Bitrix24" : "amoCRM"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{c.address}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "text-xs font-medium",
                          c.status === "active" ? "text-success" : "text-muted-foreground",
                        )}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {fmtDate(c.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Action journal — who did what, platform-wide */}
      <div className="rounded-[20px] border bg-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {t("auditTitle")}
          </h2>
        </div>
        {audit.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">{t("auditEmpty")}</p>
        ) : (
          <ul className="divide-y">
            {audit.map((a) => {
              const labelKey = AUDIT_LABEL[a.action]
              const detail = auditDetail(a.payloadJson)
              return (
                <li key={a.id} className="flex items-center gap-3 px-6 py-3 text-sm">
                  <span className="w-32 shrink-0 tabular-nums text-xs text-muted-foreground">
                    {fmtDate(a.createdAt)}
                  </span>
                  <span className="text-foreground">
                    {a.actorEmail ?? "—"}{" "}
                    <span className="text-muted-foreground">
                      {labelKey
                        ? t(`auditActions.${labelKey}` as Parameters<typeof t>[0])
                        : a.action}
                      {detail ? ` — ${detail}` : ""}
                    </span>{" "}
                    <span className="text-xs text-muted-foreground">
                      ({a.workspaceName ?? "—"})
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Ошибки платформы — API и воркеры, вместе со стеками */}
      <div className="rounded-[20px] border bg-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {t("errorsTitle")}
          </h2>
        </div>
        {errors.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-success">{t("errorsEmpty")}</p>
        ) : (
          <ul className="divide-y">
            {errors.map((e) => (
              <li key={e.id} className="px-6 py-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="w-32 shrink-0 tabular-nums text-xs text-muted-foreground">
                    {fmtDate(e.createdAt)}
                  </span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                      e.source === "api"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    {e.source}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{e.route ?? ""}</span>
                </div>
                <p className="mt-1 break-words font-medium text-foreground">{e.message}</p>
                {e.stack && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      {t("errorsStack")}
                    </summary>
                    <pre className="mt-1 overflow-x-auto rounded-lg bg-accent/60 p-3 text-xs leading-relaxed text-muted-foreground">
                      {e.stack}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Управление support-админами — только developer */}
      <AdminsCard />

      <QueuesHealthCard />

      {/* Разбор задач: то, ради чего раньше уходили в Bull Board. */}
      <QueuesExplorer />
    </div>
  )
}
