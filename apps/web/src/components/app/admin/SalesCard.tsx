"use client"

import { Link } from "@/i18n/routing"
import { cn } from "@/lib/utils"
import { getPlan } from "@replyra/shared/plans"
import { useLocale, useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

type Req = {
  id: string
  planId: string
  periodMonths: number
  amountUzs: number
  status: "new" | "done" | "cancelled"
  customerChatId: string | null
  createdAt: string
  handledBy: string | null
  userEmail: string | null
  userName: string | null
  workspaceName: string | null
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  const p = (n: number) => String(n).padStart(2, "0")
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * Продажи руками, пока онлайн-оплата отложена: уведомления владельцу в
 * Telegram и заявки на тариф с кнопкой «Включить».
 *
 * Карточка ради скорости. Раньше о покупателе владелец узнавал, только если сам
 * заглядывал в инбокс, а чтобы включить тариф, искал аккаунт по email в
 * списке воркспейсов. Теперь заявка приходит уведомлением и включается одной
 * кнопкой — а бот сам пишет клиенту, что тариф включён.
 */
export default function SalesCard() {
  const t = useTranslations("adminB")
  const locale = useLocale() as "ru" | "uz" | "en"
  const [requests, setRequests] = useState<Req[]>([])
  const [linked, setLinked] = useState<number | null>(null)
  const [linkUrl, setLinkUrl] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ id: string; text: string; ok: boolean } | null>(null)

  const load = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([
        fetch(`${API}/admin/plan-requests`, { credentials: "include" }),
        fetch(`${API}/admin/staff-telegram`, { credentials: "include" }),
      ])
      if (r.ok) setRequests(((await r.json()) as { requests: Req[] }).requests)
      if (s.ok) setLinked(((await s.json()) as { linked: number }).linked)
    } catch {
      // тихо: карточка не должна ронять консоль
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function connectTelegram() {
    setBusyId("link")
    try {
      const res = await fetch(`${API}/admin/staff-telegram/link`, {
        method: "POST",
        credentials: "include",
      })
      if (res.ok) {
        const { url } = (await res.json()) as { url: string }
        setLinkUrl(url)
        window.open(url, "_blank", "noopener,noreferrer")
      }
    } finally {
      setBusyId(null)
    }
  }

  async function disconnectTelegram() {
    setBusyId("unlink")
    try {
      await fetch(`${API}/admin/staff-telegram`, { method: "DELETE", credentials: "include" })
      setLinkUrl(null)
      await load()
    } finally {
      setBusyId(null)
    }
  }

  async function act(id: string, action: "activate" | "cancel") {
    setBusyId(id)
    setNotice(null)
    try {
      const res = await fetch(`${API}/admin/plan-requests/${id}/${action}`, {
        method: "POST",
        credentials: "include",
      })
      const body = (await res.json().catch(() => null)) as {
        notified?: boolean
        error?: string
      } | null
      if (!res.ok) {
        setNotice({
          id,
          ok: false,
          text:
            body?.error === "already_handled" ? t("salesAlreadyHandled") : t("salesActionFailed"),
        })
      } else if (action === "activate") {
        // Бот пишет клиенту, только если тот открывал бота по ссылке заявки.
        // Иначе — честно говорим, что сообщить нужно самому.
        setNotice({
          id,
          ok: true,
          text: body?.notified ? t("salesActivatedNotified") : t("salesActivatedSilent"),
        })
      }
      await load()
    } catch {
      setNotice({ id, ok: false, text: t("salesActionFailed") })
    } finally {
      setBusyId(null)
    }
  }

  const fresh = requests.filter((r) => r.status === "new").length

  return (
    <div className="rounded-[20px] border bg-card">
      <div className="border-b px-6 py-4">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
          {t("salesTitle")}
          {fresh > 0 && (
            <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
              {fresh}
            </span>
          )}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{t("salesDesc")}</p>
      </div>

      {/* Уведомления в Telegram */}
      <div className="flex flex-wrap items-center gap-3 border-b px-6 py-4 text-sm">
        <div className="min-w-0 flex-1">
          <div className="font-medium text-foreground">{t("salesTgTitle")}</div>
          <div className="text-xs text-muted-foreground">
            {linked === null
              ? "…"
              : linked > 0
                ? t("salesTgOn", { n: linked })
                : linkUrl
                  ? t("salesTgPending")
                  : t("salesTgOff")}
          </div>
        </div>
        {linkUrl && !linked ? (
          <button
            type="button"
            onClick={() => void load()}
            className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
          >
            {t("salesTgCheck")}
          </button>
        ) : null}
        {linked ? (
          <button
            type="button"
            onClick={() => void disconnectTelegram()}
            disabled={busyId === "unlink"}
            className="shrink-0 rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
          >
            {t("salesTgDisconnect")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void connectTelegram()}
            disabled={busyId === "link"}
            className="shrink-0 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          >
            {t("salesTgConnect")}
          </button>
        )}
      </div>

      {/* Заявки */}
      {requests.length === 0 ? (
        <p className="px-6 py-5 text-sm text-muted-foreground">{t("salesEmpty")}</p>
      ) : (
        <ul className="divide-y">
          {requests.map((r) => {
            const plan = getPlan(r.planId)
            return (
              <li key={r.id} className="px-6 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                      r.status === "new" && "bg-brand/20 text-foreground",
                      r.status === "done" &&
                        "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                      r.status === "cancelled" && "bg-muted text-muted-foreground",
                    )}
                  >
                    {t(`salesStatus_${r.status}`)}
                  </span>
                  <span className="font-medium text-foreground">
                    {plan?.name[locale] ?? r.planId} · {t("salesMonths", { n: r.periodMonths })} ·{" "}
                    {new Intl.NumberFormat("ru-RU").format(r.amountUzs)} {t("salesSom")}
                  </span>
                  <span className="text-xs text-muted-foreground">{fmtDate(r.createdAt)}</span>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {r.userName ?? "—"} · {r.userEmail ?? "—"}
                  {r.workspaceName ? ` · ${r.workspaceName}` : ""}
                </div>
                <div className="mt-1 text-xs">
                  {r.customerChatId ? (
                    <Link href="/app/conversations" className="text-link hover:underline">
                      {t("salesChatOpen")}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{t("salesChatNone")}</span>
                  )}
                </div>

                {r.status === "new" && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void act(r.id, "activate")}
                      disabled={busyId !== null}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
                    >
                      {busyId === r.id ? "…" : t("salesActivate")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void act(r.id, "cancel")}
                      disabled={busyId !== null}
                      className="rounded-lg border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent disabled:opacity-50"
                    >
                      {t("salesCancel")}
                    </button>
                  </div>
                )}
                {notice?.id === r.id && (
                  <p
                    role={notice.ok ? "status" : "alert"}
                    className={cn(
                      "mt-2 text-xs",
                      notice.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                    )}
                  >
                    {notice.text}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
