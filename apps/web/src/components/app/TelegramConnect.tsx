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
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-[#229ED9]/15 grid place-items-center text-[#229ED9]">
          <Send className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("title")}
          </h3>
          <p className="text-sm leading-snug text-muted-foreground">{t("desc")}</p>
        </div>
      </div>
      {agents.length === 0 && (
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

      {/*
        Инструкция здесь, а не в справке: «Возьмите токен у @BotFather» — это
        понятно тому, кто уже знает, что такое BotFather. Владелец магазина на
        этой фразе останавливался: первая живая регистрация дошла до создания
        агента и базы знаний, а канал так и не подключила. Держим свёрнутым,
        чтобы не мешать тем, кто пришёл с готовым токеном.
      */}
      <details open={bots.length === 0} className="mb-4 rounded-2xl bg-background px-4 py-3">
        <summary className="cursor-pointer text-sm font-bold text-foreground marker:text-muted-foreground">
          {t("howTitle")}
        </summary>
        <ol className="mt-3 mb-2 list-decimal space-y-2 pl-5 text-sm leading-normal text-foreground/80">
          <li>{t("howStep1")}</li>
          <li>{t("howStep2")}</li>
          <li>{t("howStep3")}</li>
          <li>{t("howStep4")}</li>
        </ol>
        <a
          href="https://t.me/BotFather"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-link hover:underline"
        >
          {t("howOpenBot")}
        </a>
      </details>

      <form onSubmit={connect} className="mb-4 flex flex-wrap gap-2.5">
        <input
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t("tokenPh")}
          className="min-w-[10rem] flex-1 basis-48 h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
        />
        <select
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          className="max-w-full min-w-0 cursor-pointer h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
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
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("submit")}
        </button>
      </form>

      {error && <p className="text-xs text-destructive mb-3">{error}</p>}

      <div className="space-y-2">
        {bots.length === 0 && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
        {bots.map((b) => (
          <div
            key={b.id}
            className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
          >
            <div className="text-sm text-foreground">
              @{b.botUsername ?? "bot"}{" "}
              <span
                className={`text-xs ${b.status === "active" ? "text-success" : "text-destructive"}`}
              >
                · {t((STATUS_KEY[b.status] ?? "statusUnknown") as never)}
              </span>
              {b.status !== "active" && (
                <p className="mt-1 text-xs text-muted-foreground">{t("statusFixHint")}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => remove(b.id)}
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
