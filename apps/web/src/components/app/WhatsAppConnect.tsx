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
    <div className="rounded-2xl border bg-card shadow-xs p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#25D366]/15 grid place-items-center text-[#25D366]">
          <MessageCircle className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <select
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          className="flex-1 h-10 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 cursor-pointer"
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
          className="h-10 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all duration-300 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("submit")}
        </button>
      </div>

      {error && (
        <p className="text-[11px] text-destructive mb-3">
          {t(
            error === "channel_not_in_plan"
              ? "errNotInPlan"
              : error === "channel_limit_reached"
                ? "errChannelLimit"
                : "err",
          )}
        </p>
      )}

      <div className="space-y-2">
        {accounts.length === 0 && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
        {accounts.map((acc) => (
          <div
            key={acc.id}
            className="flex items-center justify-between rounded-lg border border-border bg-accent/50 px-3 py-2 transition-all duration-300 hover:border-primary/15 hover:bg-accent"
          >
            <div className="text-sm text-foreground">
              +{acc.displayPhoneNumber ?? acc.wabaPhoneNumberId}{" "}
              <span className="text-[11px] text-success">· {acc.status}</span>
            </div>
            <button
              type="button"
              onClick={() => remove(acc.id)}
              className="text-muted-foreground transition-colors duration-300 hover:text-destructive"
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
