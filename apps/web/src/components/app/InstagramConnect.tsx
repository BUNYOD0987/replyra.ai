"use client"

import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Instagram, Loader2, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Account = {
  id: string
  igUsername: string | null
  igUserId: string
  status: string
}
type Agent = { id: string; name: string }

/** Причина из ?reason= (или ответа API) → фраза для владельца. */
const ERROR_KEYS: Record<string, string> = {
  channel_not_in_plan: "errNotInPlan",
  channel_limit_reached: "errChannelLimit",
  denied: "errDenied",
  expired: "errExpired",
  no_instagram_business_account: "errNoBusiness",
}

/**
 * Instagram connection card.
 *
 * Unlike Telegram (paste a token), Instagram connects via OAuth: the "Connect"
 * button redirects to Instagram (или Facebook — зависит от ключей на сервере),
 * which calls back to the API which exchanges the code and stores the account.
 * API всегда возвращает сюда с ?ig=connected или ?ig=error&reason=… — эта
 * карточка превращает их в понятную фразу и убирает параметры из адреса.
 */
export default function InstagramConnect() {
  const t = useTranslations("connect.instagram")
  const [agentId, setAgentId] = useState("")
  const [agents, setAgents] = useState<Agent[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState<"connected" | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const ig = params.get("ig")
    if (!ig) return
    if (ig === "connected") setNotice("connected")
    else setError(params.get("reason") ?? "oauth_failed")
    params.delete("ig")
    params.delete("reason")
    const rest = params.toString()
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`)
  }, [])

  async function refresh() {
    const [a, acc] = await Promise.all([api.agents.get(), api.instagram.accounts.get()])
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })))
    if (acc.data) setAccounts(acc.data as Account[])
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {})
  }, [])

  async function connect() {
    setError("")
    setLoading(true)
    try {
      // The agent is bound on the OAuth callback side via the account's default
      // agent; for now we pass it through state. The API returns the authorize URL.
      void agentId
      const { data, error: reqError } = await api.instagram.accounts.post({
        agentId: agentId || undefined,
      })
      if (reqError || !data?.url) {
        const code = (reqError as { value?: { error?: string } } | undefined)?.value?.error
        setError(code ?? "oauth_failed")
        return
      }
      // Redirect the browser to Facebook's consent screen.
      window.location.href = data.url
    } finally {
      setLoading(false)
    }
  }

  async function remove(id: string) {
    await api.instagram.accounts({ id }).delete()
    await refresh()
  }

  return (
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-[#E1306C]/15 grid place-items-center text-[#E1306C]">
          <Instagram className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("title")}
          </h3>
          <p className="text-sm leading-snug text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2.5">
        <select
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          aria-label={t("agentPh")}
          className="min-w-[10rem] flex-1 basis-48 cursor-pointer h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
        >
          <option value="">{t("agentPh")}</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <Button type="button" onClick={connect} disabled={loading} className="h-12">
          {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {t("submit")}
        </Button>
      </div>

      {notice === "connected" && (
        <output className="mb-3 block text-[13px] leading-snug font-medium text-link">
          {t("connected")}
        </output>
      )}
      {error && (
        <p role="alert" className="mb-3 text-[13px] leading-snug text-destructive">
          {t(ERROR_KEYS[error] ?? "err")}
        </p>
      )}

      <div className="space-y-2">
        {accounts.length === 0 && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
        {accounts.map((acc) => (
          <div
            key={acc.id}
            className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
          >
            <div className="min-w-0 text-sm text-foreground">
              <span className="font-bold">@{acc.igUsername ?? "instagram"}</span>{" "}
              <span
                className={cn(
                  "text-[13px]",
                  acc.status === "active" ? "text-link" : "text-destructive",
                )}
              >
                · {t(acc.status === "active" ? "statusActive" : "statusReauth")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => remove(acc.id)}
              className="text-muted-foreground transition-colors hover:text-destructive"
              aria-label={t("remove")}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
