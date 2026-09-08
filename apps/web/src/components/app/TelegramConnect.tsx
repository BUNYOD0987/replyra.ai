"use client"

import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { Loader2, Send, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Bot = { id: string; botUsername: string | null; status: string }
type Agent = { id: string; name: string }

/** The API distinguishes these; showing one generic message for all of them
 *  sent people to re-check a token that was never the problem. */
/** Статус бота человеческими словами. Карточка печатала сырое значение из
 *  базы — «invalid_token», «no_agent», — и владелец видел отладочную строку
 *  вместо объяснения, почему клиенты перестали получать ответы. */
const STATUS_KEY: Record<string, string> = {
  active: "statusActive",
  invalid_token: "statusInvalidToken",
  no_agent: "statusNoAgent",
}

const ERROR_KEY: Record<string, string> = {
  channel_limit_reached: "errChannelLimit",
  invalid_token: "errInvalidToken",
  setwebhook_failed: "errWebhook",
  connect_failed: "errConnect",
}

export default function TelegramConnect() {
  const t = useTranslations("connect.telegram")
  const [token, setToken] = useState("")
  const [agentId, setAgentId] = useState("")
  const [agents, setAgents] = useState<Agent[]>([])
  const [bots, setBots] = useState<Bot[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  // Единственного агента подставляем сами: выбор из одного варианта — это не
  // выбор, а лишний клик, на котором подключение канала и останавливалось.
  useEffect(() => {
    if (agents.length === 1 && !agentId) setAgentId(agents[0].id)
  }, [agents, agentId])

  async function refresh() {
    const [a, b] = await Promise.all([api.agents.get(), api.telegram.bots.get()])
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })))
    if (b.data) setBots(b.data as Bot[])
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {})
  }, [])

  async function connect(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!token.trim()) return
    setLoading(true)
    try {
      const { error: reqError } = await api.telegram.bots.post({
        token: token.trim(),
        agentId: agentId || null,
      })
      if (reqError) {
        const code = (reqError.value as { error?: string } | undefined)?.error
        setError(t(ERROR_KEY[code ?? ""] ?? "errConnect"))
        return
      }
      setToken("")
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  async function remove(id: string) {
    setError("")
    const { error: reqError } = await api.telegram.bots({ id }).delete()
    if (reqError) {
      setError(t("errDelete"))
      return
    }
    await refresh()
  }

  return (
    <div className="rounded-2xl border bg-card shadow-xs p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#229ED9]/15 grid place-items-center text-[#229ED9]">
          <Send className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("desc")}</p>
        </div>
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

      {/*
        Инструкция здесь, а не в справке: «Возьмите токен у @BotFather» — это
        понятно тому, кто уже знает, что такое BotFather. Владелец магазина на
        этой фразе останавливался: первая живая регистрация дошла до создания
        агента и базы знаний, а канал так и не подключила. Держим свёрнутым,
        чтобы не мешать тем, кто пришёл с готовым токеном.
      */}
      <details className="mb-4 rounded-lg border border-border bg-accent/30 px-3 py-2">
        <summary className="cursor-pointer text-xs font-medium text-foreground marker:text-muted-foreground">
          {t("howTitle")}
        </summary>
        <ol className="mt-2 mb-1 list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
          <li>{t("howStep1")}</li>
          <li>{t("howStep2")}</li>
          <li>{t("howStep3")}</li>
          <li>{t("howStep4")}</li>
        </ol>
        <a
          href="https://t.me/BotFather"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          {t("howOpenBot")}
        </a>
      </details>

      <form onSubmit={connect} className="flex flex-col sm:flex-row gap-2 mb-4">
        <input
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t("tokenPh")}
          className="flex-1 h-10 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-accent"
        />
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
        <button
          type="submit"
          disabled={loading || !token.trim() || !agentId}
          className="h-10 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all duration-300 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("submit")}
        </button>
      </form>

      {error && <p className="text-[11px] text-destructive mb-3">{error}</p>}

      <div className="space-y-2">
        {bots.length === 0 && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
        {bots.map((b) => (
          <div
            key={b.id}
            className="flex items-center justify-between rounded-lg border border-border bg-accent/50 px-3 py-2 transition-all duration-300 hover:border-primary/15 hover:bg-accent"
          >
            <div className="text-sm text-foreground">
              @{b.botUsername ?? "bot"}{" "}
              <span
                className={`text-[11px] ${b.status === "active" ? "text-success" : "text-destructive"}`}
              >
                · {t((STATUS_KEY[b.status] ?? "statusUnknown") as never)}
              </span>
              {b.status !== "active" && (
                <p className="mt-1 text-[11px] text-muted-foreground">{t("statusFixHint")}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => remove(b.id)}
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
