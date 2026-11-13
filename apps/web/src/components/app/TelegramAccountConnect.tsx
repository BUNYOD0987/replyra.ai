"use client"

import { Switch } from "@/components/ui/switch"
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
  /** false (по умолчанию) — людям из контактов владельца агент не отвечает. */
  replyToContacts: boolean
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
  const tc = useTranslations("common")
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
  // Сбой загрузки — не «агента нет» и не «аккаунтов нет» (как в TelegramConnect).
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading")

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
    setLoadState(a.data && acc.data ? "ready" : "failed")
  }

  function load() {
    refresh().catch(() => setLoadState("failed"))
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    load()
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

  // Переключатель показывает решение сразу, а при сбое возвращается назад:
  // иначе владелец видел бы «контактам не отвечаем», пока на деле отвечаем.
  async function setSkipContacts(id: string, skip: boolean) {
    setError("")
    const apply = (replyToContacts: boolean) =>
      setAccounts((list) => list.map((a) => (a.id === id ? { ...a, replyToContacts } : a)))
    apply(!skip)
    const { error: reqError } = await api.telegram
      .accounts({ id })
      .patch({ replyToContacts: !skip })
    if (reqError) {
      apply(skip)
      setError(t("errUpdate"))
    }
  }

  const inputCls =
    "min-w-[10rem] flex-1 basis-48 h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
  const btnCls =
    "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"

  return (
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-[#229ED9]/15 grid place-items-center text-[#229ED9]">
          <UserRound className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("title")}
          </h3>
          <p className="text-sm leading-snug text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      {/* Handing over a personal session is not the same decision as pasting a
          bot token, and the UI must not let it feel like one. */}
      <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 mb-4">
        <ShieldAlert className="h-4 w-4 shrink-0 text-warning mt-0.5" strokeWidth={1.5} />
        <p className="text-xs leading-relaxed text-muted-foreground">{t("warning")}</p>
      </div>

      {loadState === "failed" && (
        <p
          role="alert"
          className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {tc("loadError")}
          <button type="button" onClick={load} className="font-medium text-link hover:underline">
            {tc("retry")}
          </button>
        </p>
      )}
      {loadState === "ready" && agents.length === 0 && (
        // Без агента канал бесполезен: вебхук получает сообщение и отбрасывает
        // его, потому что отвечать некому. Раньше это выражалось намертво
        // заблокированной кнопкой без единого слова почему.
        <p className="mb-3 flex flex-wrap items-center gap-1.5 rounded-lg border bg-secondary px-3 py-2 text-xs text-muted-foreground">
          {t("noAgents")}
          <Link href="/app/agents/new" className="font-medium text-link hover:underline">
            {t("noAgentsCta")}
          </Link>
        </p>
      )}

      {!configured ? (
        <p className="text-xs text-muted-foreground mb-4">{t("errNotConfigured")}</p>
      ) : step === "phone" ? (
        <form onSubmit={sendCode} className="mb-4 flex flex-wrap gap-2.5">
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
              aria-label={t("agentPh")}
              className="max-w-full min-w-0 cursor-pointer h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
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
        <form onSubmit={verify} className="mb-4 flex flex-wrap gap-2.5">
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
            className="h-10 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            {t("cancel")}
          </button>
        </form>
      )}

      {step === "code" && !error && (
        <p className="text-xs text-muted-foreground mb-3">{t("codeHint")}</p>
      )}
      {step === "password" && !error && (
        <p className="text-xs text-muted-foreground mb-3">{t("passwordHint")}</p>
      )}
      {error && <p className="text-xs text-destructive mb-3">{error}</p>}

      <div className="space-y-2">
        {loadState === "ready" && accounts.length === 0 && (
          <p className="text-xs text-muted-foreground">{t("empty")}</p>
        )}
        {accounts.map((a) => (
          <div key={a.id} className="rounded-2xl border px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm text-foreground">
                {a.phone}
                {a.tgUsername ? (
                  <span className="text-muted-foreground"> · @{a.tgUsername}</span>
                ) : null}{" "}
                <span
                  className={`text-xs ${a.status === "active" ? "text-success" : "text-destructive"}`}
                >
                  · {a.status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => remove(a.id)}
                className="text-muted-foreground transition-colors hover:text-destructive"
                aria-label={t("remove")}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            {/* В личный номер пишут не только клиенты: родным и друзьям агент
                по умолчанию не отвечает. */}
            <div className="mt-3 flex items-start gap-3 border-t pt-3">
              <Switch
                id={`skip-contacts-${a.id}`}
                size="sm"
                className="mt-0.5"
                checked={!a.replyToContacts}
                onCheckedChange={(skip) => setSkipContacts(a.id, skip)}
              />
              <label htmlFor={`skip-contacts-${a.id}`} className="cursor-pointer">
                <span className="block text-sm text-foreground">{t("skipContacts")}</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  {t("skipContactsHint")}
                </span>
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
