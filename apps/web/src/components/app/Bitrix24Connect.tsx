"use client"

import { api } from "@/lib/api"
import { Link2, Loader2, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Connection = {
  id: string
  portalUrl: string
  status: string
}

/**
 * Bitrix24 connection card. Unlike the messaging channels (OAuth), Bitrix24
 * uses a simple inbound webhook: the user pastes the full webhook URL from
 * their B24 portal (Разработчикам → Вебхуки → Входящий) and we store it
 * encrypted. No OAuth, no App Review.
 */
export default function Bitrix24Connect() {
  const t = useTranslations("connect.bitrix24")
  const [webhookUrl, setWebhookUrl] = useState("")
  const [connection, setConnection] = useState<Connection | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function refresh() {
    const { data } = await api.bitrix24.connection.get()
    setConnection(data ?? null)
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {})
  }, [])

  async function connect(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!webhookUrl.trim()) return
    setLoading(true)
    try {
      const { error: reqError } = await api.bitrix24.connection.post({
        webhookUrl: webhookUrl.trim(),
      })
      if (reqError) {
        const code = (reqError as { value?: { error?: string } } | undefined)?.value?.error
        setError(code === "other_crm_connected" ? "other_crm" : "invalid_webhook")
        return
      }
      setWebhookUrl("")
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  async function remove(id: string) {
    await api.bitrix24.connection({ id }).delete()
    setConnection(null)
  }

  return (
    <div className="rounded-2xl border bg-card shadow-xs p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#2fc7f7]/15 grid place-items-center text-[#2fc7f7]">
          <Link2 className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      {connection ? (
        <div className="flex items-center justify-between rounded-lg border border-border bg-accent/50 px-3 py-2 transition-all duration-300 hover:border-primary/15 hover:bg-accent">
          <div className="text-sm text-foreground">
            {connection.portalUrl}{" "}
            <span className="text-[11px] text-success">· {connection.status}</span>
          </div>
          <button
            type="button"
            onClick={() => remove(connection.id)}
            className="text-muted-foreground transition-colors duration-300 hover:text-destructive"
            aria-label={t("remove")}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <form onSubmit={connect} className="flex flex-col sm:flex-row gap-2">
          <input
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder={t("urlPh")}
            className="flex-1 h-10 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-accent"
          />
          <button
            type="submit"
            disabled={loading || !webhookUrl.trim()}
            className="h-10 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all duration-300 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("submit")}
          </button>
        </form>
      )}

      {error && (
        <p className="text-[11px] text-destructive mt-3">
          {t(error === "other_crm" ? "errOtherCrm" : "err")}
        </p>
      )}
    </div>
  )
}
