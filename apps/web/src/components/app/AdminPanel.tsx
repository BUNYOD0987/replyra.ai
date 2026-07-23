"use client"

import { cn } from "@/lib/utils"
import { Activity, Building2, MessagesSquare, Users, Wallet } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

// Order matches PlanId in @replyra/shared. Kept as a plain list so the select
// never offers a value the API would reject.
const PLAN_IDS = ["free", "start", "pro", "business", "enterprise"] as const
type PlanId = (typeof PLAN_IDS)[number]

type Overview = {
  totals: { users: number; workspaces: number; conversations: number; messages: number }
  byPlan: { plan: string; count: number }[]
  mrrUZS: number
}
type Workspace = {
  id: string
  name: string
  plan: string
  createdAt: string
  ownerEmail: string | null
  ownerName: string | null
  agents: number
  conversations: number
  knowledgeSources: number
  usedMessages: number
  messageQuota: number
  channels: {
    telegram: boolean
    instagram: boolean
    whatsapp: boolean
    bitrix24: boolean
    amocrm: boolean
  }
}

type Payment = {
  id: string
  provider: string
  amount: number
  status: string
  createdAt: string
  workspaceName: string | null
  ownerEmail: string | null
}

type AuditEntry = {
  id: string
  action: string
  payloadJson: string | null
  createdAt: string
  actorEmail: string | null
  workspaceName: string | null
}

type SupportMsg = {
  id: string
  email: string
  text: string
  status: string
  reply: string | null
  createdAt: string
  workspaceName: string | null
}

type PlatformErr = {
  id: string
  source: string
  route: string | null
  message: string
  stack: string | null
  createdAt: string
}

type CrmConnection = {
  system: "bitrix24" | "amocrm"
  address: string
  status: string
  createdAt: string
  workspaceName: string | null
  ownerEmail: string | null
}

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

const CHANNEL_BADGES: Array<{ key: keyof Workspace["channels"]; label: string }> = [
  { key: "telegram", label: "TG" },
  { key: "instagram", label: "IG" },
  { key: "whatsapp", label: "WA" },
  { key: "bitrix24", label: "B24" },
  { key: "amocrm", label: "amo" },
]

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

  const newSupport = support.filter((m) => m.status === "new").length

  const cards = [
    { key: "workspaces", icon: Building2, value: overview?.totals.workspaces },
    { key: "users", icon: Users, value: overview?.totals.users },
    { key: "conversations", icon: MessagesSquare, value: overview?.totals.conversations },
    { key: "messages", icon: Activity, value: overview?.totals.messages },
    { key: "mrr", icon: Wallet, value: overview ? `${nf.format(overview.mrrUZS)}` : undefined },
  ] as const

  return (
    <div className="space-y-6">
      {/* Global rollup */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map(({ key, icon: Icon, value }) => (
          <div key={key} className="rounded-2xl border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {t(key)}
              </span>
              <Icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-foreground">
              {value ?? "…"}
            </div>
          </div>
        ))}
      </div>

      {/* Обращения владельцев — «написать разработчику» из настроек */}
      <div className="rounded-2xl border bg-card shadow-xs">
        <div className="flex items-center gap-2 border-b px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">{t("supportTitle")}</h2>
          {newSupport > 0 && (
            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
              {newSupport}
            </span>
          )}
        </div>
        {support.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">
            {t("supportEmpty")}
          </p>
        ) : (
          <ul className="divide-y">
            {support.map((m) => (
              <li key={m.id} className="px-6 py-3 text-sm">
                <div className="flex items-start gap-3">
                  <span className="w-32 shrink-0 pt-0.5 tabular-nums text-xs text-muted-foreground">
                    {fmtDate(m.createdAt)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-muted-foreground">
                      {m.email}
                      {m.workspaceName ? ` · ${m.workspaceName}` : ""}
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-foreground">
                      {m.text}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {!m.reply && (
                      <button
                        type="button"
                        onClick={() => setReplyOpenId(replyOpenId === m.id ? null : m.id)}
                        className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        {t("supportReply")}
                      </button>
                    )}
                    {m.status === "new" ? (
                      <button
                        type="button"
                        onClick={() => markRead(m.id)}
                        className="rounded-md border border-primary/40 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10"
                      >
                        {t("supportMarkRead")}
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {m.status === "replied" ? t("supportReplied") : t("supportRead")}
                      </span>
                    )}
                  </div>
                </div>

                {m.reply && (
                  <div className="mt-2 ml-35 rounded-lg border-l-2 border-primary bg-primary/5 px-3 py-2">
                    <p className="whitespace-pre-wrap break-words text-foreground">{m.reply}</p>
                  </div>
                )}

                {replyOpenId === m.id && !m.reply && (
                  <div className="mt-2 ml-35 flex gap-2">
                    <textarea
                      value={replyDrafts[m.id] ?? ""}
                      onChange={(e) => setReplyDrafts((d) => ({ ...d, [m.id]: e.target.value }))}
                      rows={2}
                      maxLength={2000}
                      placeholder={t("supportReplyPlaceholder")}
                      className="flex-1 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <button
                      type="button"
                      onClick={() => sendReply(m.id)}
                      disabled={replyingId === m.id || !(replyDrafts[m.id] ?? "").trim()}
                      className="self-end rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
                    >
                      {replyingId === m.id ? "…" : t("supportSendReply")}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Clients */}
      <div className="rounded-2xl border bg-card shadow-xs">
        <div className="border-b px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">{t("clients")}</h2>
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
                      <div className="font-medium text-foreground">{w.ownerName ?? w.name}</div>
                      <div className="text-xs text-muted-foreground">{w.ownerEmail ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        {CHANNEL_BADGES.filter(({ key }) => w.channels[key]).map(
                          ({ key, label }) => (
                            <span
                              key={key}
                              className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary"
                            >
                              {label}
                            </span>
                          ),
                        )}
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
                      <select
                        value={w.plan}
                        disabled={savingId === w.id}
                        onChange={(e) => changePlan(w.id, e.target.value as PlanId)}
                        aria-label={t("changePlan")}
                        className={cn(
                          "h-8 rounded-lg border border-border bg-accent/50 px-2 text-sm capitalize outline-none transition-colors hover:border-primary/30 focus:border-primary/50",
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
                        <span className="ml-2 text-[11px] text-destructive">{t("planErr")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payments feed — every provider webhook lands here */}
      <div className="rounded-2xl border bg-card shadow-xs">
        <div className="border-b px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">{t("paymentsTitle")}</h2>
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
      <div className="rounded-2xl border bg-card shadow-xs">
        <div className="border-b px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">{t("crmTitle")}</h2>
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
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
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
      <div className="rounded-2xl border bg-card shadow-xs">
        <div className="border-b px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">{t("auditTitle")}</h2>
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
      <div className="rounded-2xl border bg-card shadow-xs">
        <div className="border-b px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">{t("errorsTitle")}</h2>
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
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold",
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
                    <pre className="mt-1 overflow-x-auto rounded-lg bg-accent/60 p-3 text-[11px] leading-relaxed text-muted-foreground">
                      {e.stack}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* System health → Bull Board (separate admin surface, admin-gated on the API) */}
      <div className="flex items-center justify-between rounded-2xl border bg-card p-6 shadow-xs">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t("health")}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{t("healthDesc")}</p>
        </div>
        <a
          href={`${API}/admin/queues`}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          {t("openQueues")}
        </a>
      </div>
    </div>
  )
}
