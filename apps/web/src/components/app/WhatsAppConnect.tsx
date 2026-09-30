"use client"

import { api } from "@/lib/api"
import { Loader2, MessageCircle, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Account = {
  id: string
  displayPhoneNumber: string | null
  wabaPhoneNumberId: string
  status: string
}
type Agent = { id: string; name: string }

/**
 * WhatsApp connection card.
 *
 * Connects via Meta OAuth (same as Instagram): "Connect" redirects to Facebook,
 * which calls back to the API which exchanges the code and stores the number.
 * Here we only request the authorize URL + list/remove connected numbers.
 */
export default function WhatsAppConnect() {
  const t = useTranslations("connect.whatsapp")
  const [agentId, setAgentId] = useState("")
  const [agents, setAgents] = useState<Agent[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [connected, setConnected] = useState(false)

  // API возвращает сюда из Meta с ?wa=connected или ?wa=error&reason=… —
  // показываем итог словами и убираем параметры из адреса.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const wa = params.get("wa")
    if (!wa) return
    if (wa === "connected") setConnected(true)
    else setError(params.get("reason") ?? "oauth_failed")
    params.delete("wa")
    params.delete("reason")
    const rest = params.toString()
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`)
  }, [])

  async function refresh() {
    const [a, acc] = await Promise.all([api.agents.get(), api.whatsapp.accounts.get()])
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
      void agentId
      const { data, error: reqError } = await api.whatsapp.accounts.post({
        agentId: agentId || undefined,
      })
      if (reqError || !data?.url) {
        const code = (reqError as { value?: { error?: string } } | undefined)?.value?.error
        setError(code ?? "oauth_failed")
        return
      }
      window.location.href = data.url
    } finally {
      setLoading(false)
    }
  }

  async function remove(id: string) {
    await api.whatsapp.accounts({ id }).delete()
    await refresh()
  }

  return (
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-[#25D366]/15 grid place-items-center text-[#25D366]">
          <MessageCircle className="h-5 w-5" strokeWidth={1.5} />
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
        <button
          type="button"
          onClick={connect}
          disabled={loading}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("submit")}
        </button>
      </div>

      {connected && (
        <output className="mb-3 block text-[13px] leading-snug font-medium text-link">
          {t("connected")}
        </output>
      )}
      {error && (
        <p role="alert" className="mb-3 text-[13px] leading-snug text-destructive">
          {t(
            error === "channel_not_in_plan"
              ? "errNotInPlan"
              : error === "channel_limit_reached"
                ? "errChannelLimit"
                : error === "denied"
                  ? "errDenied"
                  : error === "expired"
                    ? "errExpired"
                    : "err",
          )}
        </p>
      )}

      <div className="space-y-2">
        {accounts.length === 0 && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
        {accounts.map((acc) => (
          <div
            key={acc.id}
            className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
          >
            <div className="text-sm text-foreground">
              +{acc.displayPhoneNumber ?? acc.wabaPhoneNumberId}{" "}
              <span className="text-xs text-success">· {acc.status}</span>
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
