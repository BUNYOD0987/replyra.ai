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
  const tc = useTranslations("common")
  const [webhookUrl, setWebhookUrl] = useState("")
  const [connection, setConnection] = useState<Connection | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  // Не узнали, подключена ли CRM, — не показываем форму подключения: при сбое
  // API владелец видел «подключите» у давно работающей Bitrix24.
  const [loadFailed, setLoadFailed] = useState(false)

  async function refresh() {
    const { data, error: loadError } = await api.bitrix24.connection.get()
    if (loadError) {
      setLoadFailed(true)
      return
    }
    setLoadFailed(false)
    setConnection(data ?? null)
  }

  function load() {
    refresh().catch(() => setLoadFailed(true))
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    load()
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
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-[#2fc7f7]/15 grid place-items-center text-[#2fc7f7]">
          <Link2 className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("title")}
          </h3>
          <p className="text-sm leading-snug text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      {connection ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3">
          <div className="text-sm text-foreground">
            {connection.portalUrl}{" "}
            <span className="text-xs text-success">· {connection.status}</span>
          </div>
          <button
            type="button"
            onClick={() => remove(connection.id)}
            className="text-muted-foreground transition-colors hover:text-destructive"
            aria-label={t("remove")}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ) : loadFailed ? (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {tc("loadError")}
          <button type="button" onClick={load} className="font-medium text-link hover:underline">
            {tc("retry")}
          </button>
        </p>
      ) : (
        <form onSubmit={connect} className="flex flex-wrap gap-2.5">
          <input
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder={t("urlPh")}
            className="min-w-[10rem] flex-1 basis-48 h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={loading || !webhookUrl.trim()}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("submit")}
          </button>
        </form>
      )}

      {error && (
        <p className="text-xs text-destructive mt-3">
          {t(error === "other_crm" ? "errOtherCrm" : "err")}
        </p>
      )}
    </div>
  )
}
