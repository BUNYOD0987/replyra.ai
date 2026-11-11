"use client"

import ConfirmDialog from "@/components/app/admin/ConfirmDialog"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { Bell, Briefcase, Check, Loader2, QrCode, Send, TriangleAlert } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

type Business = {
  ownerUsername: string | null
  ownerName: string | null
  canReply: boolean
  isEnabled: boolean
}
type Bot = {
  id: string
  botUsername: string | null
  status: string
  notifyEnabled?: boolean
  business?: Business[]
}

/** Как назвать бизнес-аккаунт владельцу: @username, иначе имя. */
function ownerLabel(b: Business): string {
  return b.ownerUsername ? `@${b.ownerUsername}` : (b.ownerName ?? "Telegram")
}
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
  const tc = useTranslations("common")
  const [token, setToken] = useState("")
  const [agentId, setAgentId] = useState("")
  const [agents, setAgents] = useState<Agent[]>([])
  const [bots, setBots] = useState<Bot[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  // Пустые списки до загрузки и после сбоя — не то же, что «агента нет» или
  // «ботов нет». Раньше ошибка API проглатывалась, и владелец с работающим
  // ботом читал «Сначала нужен агент» и «Подключённых ботов пока нет».
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading")
  // Ссылка «получать уведомления», выданная для бота, — ждём, пока владелец
  // нажмёт Start (страница сама перепроверяет список ботов).
  const [notifyLink, setNotifyLink] = useState<{ botId: string; url: string } | null>(null)
  const [notifyBusy, setNotifyBusy] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Бот, которого владелец собирается отключить: одним нажатием клиенты
  // переставали получать ответы, поэтому сначала подтверждение.
  const [removeBot, setRemoveBot] = useState<Bot | null>(null)
  // Бот, для которого владелец начал подключать бизнес-аккаунт: показываем
  // шаги и ждём апдейта business_connection (страница перепроверяет список).
  const [bizPending, setBizPending] = useState<string | null>(null)
  const [bizBusy, setBizBusy] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState("")

  // Единственного агента подставляем сами: выбор из одного варианта — это не
  // выбор, а лишний клик, на котором подключение канала и останавливалось.
  useEffect(() => {
    if (agents.length === 1 && !agentId) setAgentId(agents[0].id)
  }, [agents, agentId])

  async function refresh() {
    const [a, b] = await Promise.all([api.agents.get(), api.telegram.bots.get()])
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })))
    if (b.data) setBots(b.data as Bot[])
    setLoadState(a.data && b.data ? "ready" : "failed")
  }

  function load() {
    refresh().catch(() => setLoadState("failed"))
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    load()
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

  // Пока ссылка открыта, раз в 3 с смотрим, включились ли уведомления:
  // владелец жмёт Start в Telegram и возвращается — без перезагрузки.
  useEffect(() => {
    if (!notifyLink) return
    const started = Date.now()
    pollRef.current = setInterval(async () => {
      const { data } = await api.telegram.bots.get().catch(() => ({ data: null }))
      if (data) setBots(data as Bot[])
      const on = (data as Bot[] | null)?.find((x) => x.id === notifyLink.botId)?.notifyEnabled
      if (on || Date.now() - started > 15 * 60_000) {
        setNotifyLink(null)
      }
    }, 3000)
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [notifyLink])

  // Пока владелец проходит шаги в Telegram, раз в 3 с смотрим, пришло ли
  // подключение. Без этого после настройки в телефоне карточка молчала бы.
  useEffect(() => {
    if (!bizPending) return
    const started = Date.now()
    const timer = setInterval(async () => {
      const { data } = await api.telegram.bots.get().catch(() => ({ data: null }))
      if (data) setBots(data as Bot[])
      const found = (data as Bot[] | null)?.find((x) => x.id === bizPending)?.business?.length
      if (found || Date.now() - started > 15 * 60_000) setBizPending(null)
    }, 3000)
    return () => clearInterval(timer)
  }, [bizPending])

  // Сначала подписываем бота на бизнес-апдейты, потом владелец подключает его
  // в Telegram: в обратном порядке Telegram не прислал бы само подключение.
  async function enableBusiness(id: string) {
    setError("")
    setBizBusy(id)
    try {
      const { error: reqError } = await api.telegram.bots({ id }).business.post()
      if (reqError) {
        setError(t("bizErr"))
        return
      }
      setBizPending(id)
    } finally {
      setBizBusy(null)
    }
  }

  async function enableNotify(id: string) {
    setError("")
    setNotifyBusy(id)
    try {
      const { data, error: reqError } = await api.telegram.bots({ id })["notify-link"].post()
      const url = data && "url" in data ? data.url : undefined
      if (reqError || !url) {
        setError(t("notifyErr"))
        return
      }
      setNotifyLink({ botId: id, url })
    } finally {
      setNotifyBusy(null)
    }
  }

  async function disableNotify(id: string) {
    setError("")
    setNotifyBusy(id)
    try {
      await api.telegram.bots({ id }).notify.delete()
      await refresh()
    } finally {
      setNotifyBusy(null)
    }
  }

  async function remove(id: string) {
    setError("")
    setRemoveError("")
    setRemoving(true)
    try {
      const { error: reqError } = await api.telegram.bots({ id }).delete()
      if (reqError) {
        setRemoveError(t("errDelete"))
        return
      }
      setRemoveBot(null)
      await refresh()
    } catch {
      setRemoveError(t("errDelete"))
    } finally {
      setRemoving(false)
    }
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
          aria-label={t("tokenPh")}
          className="min-w-[10rem] flex-1 basis-48 h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
        />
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

      <div className="flex flex-col gap-2.5">
        {loadState === "ready" && bots.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        )}
        {bots.map((b) => {
          const name = b.botUsername ?? "bot"
          const pending = notifyLink?.botId === b.id
          return (
            <div key={b.id} className="flex flex-col gap-3 rounded-2xl border px-4 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-bold text-foreground">@{name}</div>
                  <span
                    className={`text-[13px] ${b.status === "active" ? "text-link" : "text-destructive"}`}
                  >
                    {t((STATUS_KEY[b.status] ?? "statusUnknown") as never)}
                  </span>
                  {b.status !== "active" && (
                    <p className="mt-1 text-[13px] text-muted-foreground">{t("statusFixHint")}</p>
                  )}
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setRemoveError("")
                    setRemoveBot(b)
                  }}
                >
                  {t("remove")}
                </Button>
              </div>

              {/* Уведомления владельцу — в этом же боте. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3">
                {b.notifyEnabled ? (
                  <>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-online-soft text-link">
                      <Check className="size-4" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-1 basis-56 flex-col">
                      <span className="text-sm font-bold text-foreground">{t("notifyOn")}</span>
                      <span className="text-[13px] text-muted-foreground">
                        {t("notifyOnHint", { bot: name })}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => disableNotify(b.id)}
                      disabled={notifyBusy === b.id}
                    >
                      {t("notifyOff")}
                    </Button>
                  </>
                ) : pending && notifyLink ? (
                  <>
                    <Loader2
                      className="size-4 shrink-0 animate-spin text-muted-foreground"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 basis-56 text-sm text-foreground/80">
                      {t("notifyPending")}
                    </span>
                    <Button asChild size="sm">
                      <a href={notifyLink.url} target="_blank" rel="noopener noreferrer">
                        <Send className="size-4" />
                        {t("notifyOpen", { bot: name })}
                      </a>
                    </Button>
                  </>
                ) : (
                  <>
                    <Bell className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 basis-56 text-sm text-foreground/80">
                      {t("notifyPitch")}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => enableNotify(b.id)}
                      disabled={notifyBusy === b.id || b.status !== "active"}
                    >
                      {notifyBusy === b.id && <Loader2 className="size-4 animate-spin" />}
                      {t("notifyEnable")}
                    </Button>
                  </>
                )}
              </div>

              {/* QR-табличка: гость в зале сканирует код и попадает в этого бота. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3">
                <QrCode className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 basis-56 text-sm text-foreground/80">
                  {t("qrPitch")}
                </span>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/app/qr?bot=${b.id}`}>{t("qrOpen")}</Link>
                </Button>
              </div>

              {/* Бизнес-аккаунт: агент отвечает в обычном аккаунте магазина. */}
              <div className="flex flex-col gap-2 border-t pt-3">
                {(b.business ?? []).map((c) => (
                  <div key={ownerLabel(c)} className="flex items-start gap-3">
                    {c.isEnabled && c.canReply ? (
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-online-soft text-link">
                        <Check className="size-4" aria-hidden />
                      </span>
                    ) : (
                      <TriangleAlert
                        className="mt-1 size-4 shrink-0 text-destructive"
                        aria-hidden
                      />
                    )}
                    <span className="flex min-w-0 flex-col">
                      {c.isEnabled && c.canReply ? (
                        <>
                          <span className="text-sm font-bold text-foreground">
                            {t("bizOn", { owner: ownerLabel(c) })}
                          </span>
                          <span className="text-[13px] text-muted-foreground">
                            {t("bizOnHint")}
                          </span>
                        </>
                      ) : (
                        <span className="text-sm text-foreground/80">
                          {c.isEnabled ? t("bizNoReply") : t("bizOff", { owner: ownerLabel(c) })}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
                {!(b.business ?? []).some((c) => c.isEnabled) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Briefcase className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 basis-56 text-sm text-foreground/80">
                      {t("bizPitch")}
                    </span>
                    {bizPending !== b.id && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => enableBusiness(b.id)}
                        disabled={bizBusy === b.id || b.status !== "active"}
                      >
                        {bizBusy === b.id && <Loader2 className="size-4 animate-spin" />}
                        {t("bizEnable")}
                      </Button>
                    )}
                  </div>
                )}
                {bizPending === b.id && (
                  <div className="rounded-2xl bg-background px-4 py-3">
                    <p className="text-[13px] text-muted-foreground">{t("bizNeedsPremium")}</p>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-normal text-foreground/80">
                      <li>{t("bizStep1", { bot: name })}</li>
                      <li>{t("bizStep2", { bot: name })}</li>
                      <li>{t("bizStep3")}</li>
                    </ol>
                    <p className="mt-2 flex items-center gap-2 text-[13px] text-muted-foreground">
                      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                      {t("bizPending")}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        open={removeBot !== null}
        title={t("confirmRemoveTitle")}
        description={t("confirmRemoveDesc", { bot: removeBot?.botUsername ?? "bot" })}
        confirmLabel={t("remove")}
        destructive
        busy={removing}
        error={removeError}
        onConfirm={() => removeBot && void remove(removeBot.id)}
        onCancel={() => setRemoveBot(null)}
      />
    </div>
  )
}
