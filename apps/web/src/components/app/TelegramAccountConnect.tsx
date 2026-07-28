"use client"

import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { KeyRound, Loader2, ShieldAlert, Trash2, UserRound } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Account = {
  id: string
  phone: string
  tgUsername: string | null
  status: string
  lastError?: string | null
}
type Agent = { id: string; name: string }

/** Telegram tells us exactly what went wrong; collapsing that into one message
 *  sends people to re-check a phone number that was never the problem. */
const ERROR_KEY: Record<string, string> = {
  channel_limit_reached: "errChannelLimit",
  phone_invalid: "errPhone",
  phone_banned: "errBanned",
  code_invalid: "errCode",
  code_expired: "errExpired",
  password_invalid: "errPassword",
  flood_wait: "errFlood",
  login_expired: "errExpired",
  mtproto_not_configured: "errNotConfigured",
  login_failed: "errGeneric",
}

type Step = "phone" | "code" | "password"

export default function TelegramAccountConnect() {
  const t = useTranslations("connect.telegramAccount")
  const [configured, setConfigured] = useState(true)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [agents, setAgents] = useState<Agent[]>([])

  const [step, setStep] = useState<Step>("phone")
  const [phone, setPhone] = useState("")
  const [agentId, setAgentId] = useState("")
  const [pendingId, setPendingId] = useState("")
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  // Единственного агента подставляем сами: выбор из одного варианта — это не
  // выбор, а лишний клик, на котором подключение канала и останавливалось.
  useEffect(() => {
    if (agents.length === 1 && !agentId) setAgentId(agents[0].id)
  }, [agents, agentId])

  async function refresh() {
    const [a, acc] = await Promise.all([api.agents.get(), api.telegram.accounts.get()])
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })))
    if (acc.data) {
      setConfigured(acc.data.configured)
      setAccounts(acc.data.accounts as Account[])
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {})
  }, [])

  function fail(reqError: unknown): void {
    const code = (reqError as { value?: { error?: string } } | undefined)?.value?.error
    setError(t(ERROR_KEY[code ?? ""] ?? "errGeneric"))
  }

  function reset() {
    setStep("phone")
    setPendingId("")
    setCode("")
    setPassword("")
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!phone.trim() || !agentId) return
    setLoading(true)
    try {
      const { data, error: reqError } = await api.telegram.accounts.login.post({
        phone: phone.trim(),
        agentId,
      })
      if (reqError || !data || !("pendingId" in data)) return fail(reqError)
      setPendingId(data.pendingId)
      setStep("code")
    } finally {
      setLoading(false)
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!code.trim()) return
    if (step === "password" && !password) return
    setLoading(true)
    try {
      const { data, error: reqError } = await api.telegram.accounts.verify.post({
        pendingId,
        code: code.trim(),
        ...(step === "password" ? { password } : {}),
      })
      if (reqError || !data) return fail(reqError)
      // Telegram asked for the cloud password — it is requested only now, and
      // only because Telegram demanded it, never speculatively.
      if ("needsPassword" in data && data.needsPassword) {
        setStep("password")
        return
      }
      setPhone("")
      reset()
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  async function remove(id: string) {
    setError("")
    const { error: reqError } = await api.telegram.accounts({ id }).delete()
    if (reqError) {
      setError(t("errDelete"))
      return
    }
    await refresh()
  }

  const inputCls =
    "flex-1 h-10 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-accent"
  const btnCls =
    "h-10 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all duration-300 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"

  return (
    <div className="rounded-2xl border bg-card shadow-xs p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#229ED9]/15 grid place-items-center text-[#229ED9]">
          <UserRound className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      {/* Handing over a personal session is not the same decision as pasting a
          bot token, and the UI must not let it feel like one. */}
      <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 mb-4">
        <ShieldAlert className="h-4 w-4 shrink-0 text-warning mt-0.5" strokeWidth={1.5} />
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("warning")}</p>
      </div>

      {agents.length === 0 && (
        // Без агента канал бесполезен: вебхук получает сообщение и отбрасывает
        // его, потому что отвечать некому. Раньше это выражалось намертво
        // заблокированной кнопкой без единого слова почему.
        <p className="mb-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
          {t("noAgents")}
          <Link href="/app/agents/new" className="font-medium text-primary hover:underline">
            {t("noAgentsCta")}
          </Link>
        </p>
      )}

      {!configured ? (
        <p className="text-xs text-muted-foreground mb-4">{t("errNotConfigured")}</p>
      ) : step === "phone" ? (
        <form onSubmit={sendCode} className="flex flex-col sm:flex-row gap-2 mb-4">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t("phonePh")}
            inputMode="tel"
            autoComplete="tel"
            className={inputCls}
          />
          {/* Селектор агента показываем, только когда выбор существует:
              с единственным агентом он подставлен автоматически, и лишний
              контрол в форме только мешал ввести номер и нажать кнопку. */}
          {agents.length > 1 && (
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="h-10 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 cursor-pointer"
            >
              <option value="">{t("agentPh")}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          <button type="submit" disabled={loading || !phone.trim() || !agentId} className={btnCls}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("sendCode")}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col sm:flex-row gap-2 mb-4">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={t("codePh")}
            inputMode="numeric"
            autoComplete="one-time-code"
            className={inputCls}
          />
          {step === "password" && (
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("passwordPh")}
              type="password"
              autoComplete="current-password"
              className={inputCls}
            />
          )}
          <button
            type="submit"
            disabled={loading || !code.trim() || (step === "password" && !password)}
            className={btnCls}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {step === "password" ? <KeyRound className="h-4 w-4" /> : null}
            {t("confirm")}
          </button>
          <button
            type="button"
            onClick={reset}
            className="h-10 rounded-lg px-3 text-sm text-muted-foreground transition-colors duration-300 hover:text-foreground"
          >
            {t("cancel")}
          </button>
        </form>
      )}

      {step === "code" && !error && (
        <p className="text-[11px] text-muted-foreground mb-3">{t("codeHint")}</p>
      )}
      {step === "password" && !error && (
        <p className="text-[11px] text-muted-foreground mb-3">{t("passwordHint")}</p>
      )}
      {error && <p className="text-[11px] text-destructive mb-3">{error}</p>}

      <div className="space-y-2">
        {accounts.length === 0 && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
        {accounts.map((a) => (
          <div
            key={a.id}
            className="flex items-center justify-between rounded-lg border border-border bg-accent/50 px-3 py-2 transition-all duration-300 hover:border-primary/15 hover:bg-accent"
          >
            <div className="text-sm text-foreground">
              {a.phone}
              {a.tgUsername ? (
                <span className="text-muted-foreground"> · @{a.tgUsername}</span>
              ) : null}{" "}
              <span
                className={`text-[11px] ${a.status === "active" ? "text-success" : "text-destructive"}`}
              >
                · {a.status}
              </span>
            </div>
            <button
              type="button"
              onClick={() => remove(a.id)}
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
