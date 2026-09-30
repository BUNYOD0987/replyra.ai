"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getPlan } from "@replyra/shared/plans"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import type { WorkspaceDetail } from "./admin-types"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"
const nf = new Intl.NumberFormat("ru-RU")

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`
}

// Названия брендов не переводятся; остальные каналы — из словаря Диалогов
// (conversationsB.channel_*), чтобы поддержка называла канал так же, как его
// видит клиент у себя, а не сырым кодом «web».
const CHANNEL_BRAND: Record<string, string> = {
  telegram: "Telegram",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  bitrix24: "Bitrix24",
  amocrm: "amoCRM",
}

const CHANNELS: Array<keyof WorkspaceDetail["channels"]> = [
  "telegram",
  "instagram",
  "whatsapp",
  "widget",
  "bitrix24",
  "amocrm",
]

/**
 * Карточка пользователя для поддержки: read-only. Крупный вердикт «почему бот
 * молчит» + каналы, агенты, тариф, сообщения и последние диалоги. Данные —
 * из `/admin/workspaces/:id/detail` (гейт canHelpUsers на API).
 */
export default function UserDetailDialog({
  workspaceId,
  canModerate = false,
  onClose,
}: {
  workspaceId: string | null
  /** Бан и удаление. У консоли поддержки этого права нет: она видит
   * состояние, включая плашку о бане, но кнопок не получает. */
  canModerate?: boolean
  onClose: () => void
}) {
  const t = useTranslations("adminB")
  const tc = useTranslations("common")
  const tConv = useTranslations("conversationsB")
  const locale = useLocale() as "ru" | "uz" | "en"
  const [data, setData] = useState<WorkspaceDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [reason, setReason] = useState("")
  const [confirmEmail, setConfirmEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(false)

  useEffect(() => {
    // Поля сбрасываем на каждой смене карточки: иначе причина, набранная для
    // одного пользователя, осталась бы в форме для следующего.
    setReason("")
    setConfirmEmail("")
    setActionError(false)
    if (!workspaceId) {
      setData(null)
      return
    }
    let alive = true
    setLoading(true)
    fetch(`${API}/admin/workspaces/${workspaceId}/detail`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive) setData(d as WorkspaceDetail | null)
      })
      .catch(() => {
        if (alive) setData(null)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [workspaceId])

  const reasonText = (reason: WorkspaceDetail["botStatus"]["reason"]) =>
    reason === "owner_banned"
      ? t("botOwnerBanned")
      : reason === "no_agent"
        ? t("botNoAgent")
        : reason === "no_channel"
          ? t("botNoChannel")
          : reason === "no_activity"
            ? t("botNoActivity")
            : ""

  const ownerId = data?.workspace.ownerId ?? null
  const ownerEmail = data?.workspace.ownerEmail ?? ""
  const bannedAt = data?.workspace.ownerBannedAt ?? null

  /** Одно действие над пользователем. Успех закрывает карточку: список
   * воркспейсов перечитается сам, а показывать протухшие данные незачем. */
  async function moderate(path: string, method: string, body?: unknown) {
    if (!ownerId) return
    setBusy(true)
    setActionError(false)
    try {
      const res = await fetch(`${API}${path}`, {
        method,
        credentials: "include",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (!res.ok) {
        setActionError(true)
        return
      }
      onClose()
    } catch {
      setActionError(true)
    } finally {
      setBusy(false)
    }
  }

  const channelLabel = (channel: string) => {
    if (CHANNEL_BRAND[channel]) return CHANNEL_BRAND[channel]
    const key = `channel_${channel}` as Parameters<typeof tConv>[0]
    // Канал, которого нет в словаре (новый код), — как есть, а не падение.
    return tConv.has(key) ? tConv(key) : channel
  }

  const agentStatusText = (s: string) =>
    s === "active" ? t("agentActive") : s === "paused" ? t("agentPaused") : t("agentDraft")

  return (
    <Dialog
      open={workspaceId !== null}
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg" closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{data?.workspace.ownerName ?? data?.workspace.name ?? "…"}</DialogTitle>
          <DialogDescription>{data?.workspace.ownerEmail ?? ""}</DialogDescription>
        </DialogHeader>

        {loading || !data ? (
          <p className="py-8 text-center text-sm text-muted-foreground">…</p>
        ) : (
          <div className="space-y-5 text-sm">
            {/* Вердикт — крупно и по-человечески */}
            <div
              className={`rounded-xl px-4 py-3 font-semibold ${
                data.botStatus.ok
                  ? "bg-green-500/10 text-green-600 dark:text-green-400"
                  : "bg-destructive/10 text-destructive"
              }`}
            >
              {data.botStatus.ok
                ? `🟢 ${t("botOk")}`
                : `🔴 ${t("botSilent")}: ${reasonText(data.botStatus.reason)}`}
            </div>

            {/* Тариф / регистрация / сообщения */}
            <div className="grid grid-cols-2 gap-2 text-muted-foreground">
              <div>
                {t("plan")}:{" "}
                <span className="text-foreground">
                  {getPlan(data.workspace.plan)?.name[locale] ?? data.workspace.plan}
                </span>
              </div>
              <div>
                {t("created")}:{" "}
                <span className="text-foreground">{fmtDate(data.workspace.createdAt)}</span>
              </div>
              {/* Срок тарифа: без него ручная выдача молча заканчивалась, и
                  поддержка не видела, почему клиент вдруг снова на Start. */}
              {(data.workspace.periodEnd || data.workspace.plan !== "free") && (
                <div className="col-span-2">
                  {t("planPeriod")}:{" "}
                  <span className="text-foreground">
                    {data.workspace.periodEnd
                      ? t("planUntil", { date: fmtDate(data.workspace.periodEnd) })
                      : t("planForever")}
                    {data.workspace.manual ? ` · ${t("planManual")}` : ""}
                  </span>
                </div>
              )}
              <div className="col-span-2">
                {t("usage")}:{" "}
                <span className="text-foreground">
                  {nf.format(data.usage.usedMessages)} /{" "}
                  {data.usage.messageQuota === 0 ? "∞" : nf.format(data.usage.messageQuota)}
                </span>
              </div>
            </div>

            {/* Каналы */}
            <div>
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("channels")}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CHANNELS.map((key) => (
                  <span
                    key={key}
                    className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                      data.channels[key]
                        ? "bg-green-500/10 text-green-600 dark:text-green-400"
                        : "bg-muted text-muted-foreground line-through"
                    }`}
                  >
                    {channelLabel(key)}
                  </span>
                ))}
              </div>
            </div>

            {/* Агенты */}
            <div>
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("agents")}
              </div>
              {data.agents.length === 0 ? (
                <p className="text-muted-foreground">{t("noAgentsYet")}</p>
              ) : (
                <ul className="space-y-1">
                  {data.agents.map((a) => (
                    <li key={a.id} className="flex items-center justify-between">
                      <span className="text-foreground">{a.name}</span>
                      <span
                        className={
                          a.status === "active"
                            ? "text-green-600 dark:text-green-400"
                            : "text-muted-foreground"
                        }
                      >
                        {agentStatusText(a.status)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Последние диалоги */}
            <div>
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("recentDialogs")}
              </div>
              {data.recentConversations.length === 0 ? (
                <p className="text-muted-foreground">{t("noDialogs")}</p>
              ) : (
                <ul className="space-y-1">
                  {data.recentConversations.map((c) => (
                    <li key={c.id} className="flex items-center justify-between text-xs">
                      <span className="text-foreground">
                        {c.contactName ?? "—"}{" "}
                        <span className="text-muted-foreground">· {channelLabel(c.channel)}</span>
                      </span>
                      <span className="text-muted-foreground">{fmtDate(c.lastMessageAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Плашка о бане видна ЛЮБОМУ, кто открыл карточку, включая
                поддержку: понимать, почему клиент молчит, нужно и ей. */}
            {bannedAt && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3">
                <p className="font-semibold text-destructive">
                  {t("bannedOn", { date: fmtDate(bannedAt) })}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {data.workspace.ownerBanReason ?? ""}
                </p>
              </div>
            )}

            {/* Кнопки — только developer. */}
            {canModerate && ownerId && (
              <div className="space-y-3 border-t border-border pt-4">
                {actionError && <p className="text-xs text-destructive">{t("actionFailed")}</p>}

                {!bannedAt ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      moderate(`/admin/users/${ownerId}/ban`, "POST", { reason: reason.trim() })
                    }}
                    className="space-y-2"
                  >
                    <label
                      className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
                      htmlFor="ban-reason"
                    >
                      {t("banReason")}
                    </label>
                    <input
                      id="ban-reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    />
                    <p className="text-xs text-muted-foreground">{t("banReasonHint")}</p>
                    <button
                      type="submit"
                      disabled={busy || !reason.trim()}
                      className="rounded-lg bg-destructive px-3 py-2 text-sm font-medium text-destructive-foreground disabled:opacity-50"
                    >
                      {t("banSubmit")}
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => moderate(`/admin/users/${ownerId}/unban`, "POST")}
                      disabled={busy}
                      className="rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50"
                    >
                      {t("unban")}
                    </button>

                    <div className="space-y-2 rounded-lg border border-destructive/30 p-3">
                      <p className="text-xs text-muted-foreground">{t("deleteHint")}</p>
                      <input
                        value={confirmEmail}
                        onChange={(e) => setConfirmEmail(e.target.value)}
                        placeholder={t("deleteConfirm", { email: ownerEmail })}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                      />
                      {/* Совпадение email — защита от промаха, не от злого
                          умысла: настоящий гейт на сервере это требование
                          «сначала бан». */}
                      <button
                        type="button"
                        onClick={() => moderate(`/admin/users/${ownerId}`, "DELETE")}
                        disabled={busy || confirmEmail.trim() !== ownerEmail}
                        className="rounded-lg bg-destructive px-3 py-2 text-sm font-medium text-destructive-foreground disabled:opacity-50"
                      >
                        {t("deleteSubmit")}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
