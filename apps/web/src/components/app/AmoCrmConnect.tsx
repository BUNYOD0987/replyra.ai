"use client"

import { api } from "@/lib/api"
import { KeyRound, Loader2, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Connection = { id: string; subdomain: string; domain: string; status: string }

/**
 * amoCRM connection card.
 *
 * Auth is a long-lived token the owner generates in their own account (Settings
 * → Integrations → Keys), not OAuth: no app to register, no review to pass, and
 * nothing that silently expires when a refresh token rotates. Same shape as the
 * Bitrix24 card — paste one credential, we prove it against the live account
 * before storing it.
 */

/** amoCRM tells us exactly why it refused; one generic message would send
 *  people to regenerate a token that was never the problem. */
const ERROR_KEY: Record<string, string> = {
  invalid_subdomain: "errAccount",
  unauthorized: "errToken",
  forbidden: "errForbidden",
  subscription_expired: "errSubscription",
  account_not_found: "errAccount",
  unreachable: "errUnreachable",
  connect_failed: "errGeneric",
  other_crm_connected: "errOtherCrm",
}

export default function AmoCrmConnect() {
  const t = useTranslations("connect.amocrm")
  const [account, setAccount] = useState("")
  const [token, setToken] = useState("")
  const [connection, setConnection] = useState<Connection | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function refresh() {
    const { data } = await api.amocrm.connection.get()
    setConnection((data as Connection | null) ?? null)
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {})
  }, [])

  async function connect(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!account.trim() || !token.trim()) return
    setLoading(true)
    try {
      const { error: reqError } = await api.amocrm.connection.post({
        account: account.trim(),
        token: token.trim(),
      })
      if (reqError) {
        const code = (reqError as { value?: { error?: string } } | undefined)?.value?.error
        setError(t(ERROR_KEY[code ?? ""] ?? "errGeneric"))
        return
      }
      setAccount("")
      setToken("")
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  async function remove() {
    setError("")
    const { error: reqError } = await api.amocrm.connection.delete()
    if (reqError) {
      setError(t("errDelete"))
      return
    }
    setConnection(null)
  }

  const inputCls =
    "h-10 flex-1 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-accent"

  return (
    <div className="rounded-2xl border bg-card shadow-xs p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#2ea3f2]/15 grid place-items-center text-[#2ea3f2]">
          <KeyRound className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      {connection ? (
        <div className="flex items-center justify-between rounded-lg border border-border bg-accent/50 px-3 py-2">
          <div className="text-sm text-foreground">
            {connection.subdomain}.{connection.domain}{" "}
            <span
              className={`text-[11px] ${connection.status === "active" ? "text-success" : "text-destructive"}`}
            >
              · {connection.status}
            </span>
          </div>
          <button
            type="button"
            onClick={remove}
            className="text-muted-foreground transition-colors duration-300 hover:text-destructive"
            aria-label={t("remove")}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <>
          <form onSubmit={connect} className="flex flex-col gap-2 sm:flex-row">
            <input
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder={t("accountPh")}
              className={inputCls}
            />
            <input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={t("tokenPh")}
              type="password"
              autoComplete="off"
              className={inputCls}
            />
            <button
              type="submit"
              disabled={loading || !account.trim() || !token.trim()}
              className="h-10 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all duration-300 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("submit")}
            </button>
          </form>
          <p className="mt-2 text-[11px] text-muted-foreground">{t("hint")}</p>
        </>
      )}

      {error && <p className="mt-3 text-[11px] text-destructive">{error}</p>}
    </div>
  )
}
