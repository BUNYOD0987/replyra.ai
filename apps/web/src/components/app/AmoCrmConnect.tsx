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
  const tc = useTranslations("common")
  const [account, setAccount] = useState("")
  const [token, setToken] = useState("")
  const [connection, setConnection] = useState<Connection | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  // Не узнали, подключена ли CRM, — не показываем форму подключения: при сбое
  // API владелец видел «подключите» у давно работающей amoCRM.
  const [loadFailed, setLoadFailed] = useState(false)

  async function refresh() {
    const { data, error: loadError } = await api.amocrm.connection.get()
    if (loadError) {
      setLoadFailed(true)
      return
    }
    setLoadFailed(false)
    setConnection((data as Connection | null) ?? null)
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
    "min-w-[10rem] flex-1 basis-48 h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"

  return (
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-[#2ea3f2]/15 grid place-items-center text-[#2ea3f2]">
          <KeyRound className="h-5 w-5" strokeWidth={1.5} />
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
            {connection.subdomain}.{connection.domain}{" "}
            <span
              className={`text-xs ${connection.status === "active" ? "text-success" : "text-destructive"}`}
            >
              · {connection.status}
            </span>
          </div>
          <button
            type="button"
            onClick={remove}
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
        <>
          <form
            onSubmit={connect}
            className="flex flex-wrap gap-2.5 [&>input]:min-w-[11rem] [&>input]:flex-1"
          >
            {/* Пример адреса вместо фразы «Ваш адрес (например mycompany)»:
                она не влезала в поле на телефоне и обрывалась на «mycon…».
                parseAccount принимает и поддомен, и полный адрес, так что
                пример заодно показывает формат. Подпись — в aria-label. */}
            <input
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder={t("accountPh")}
              aria-label={t("accountLabel")}
              // Без этих атрибутов браузер принимал пару «адрес + токен» за форму
              // входа и подставлял почту и пароль от кабинета — пароль уходил
              // бы в amoCRM вместо токена.
              name="amocrm-account"
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              className={inputCls}
            />
            <input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={t("tokenPh")}
              aria-label={t("tokenPh")}
              name="amocrm-token"
              type="password"
              autoComplete="new-password"
              data-1p-ignore
              data-lpignore="true"
              className={inputCls}
            />
            <button
              type="submit"
              disabled={loading || !account.trim() || !token.trim()}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("submit")}
            </button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">{t("hint")}</p>
        </>
      )}

      {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
    </div>
  )
}
