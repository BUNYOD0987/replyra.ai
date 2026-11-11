"use client"

import ConfirmDialog from "@/components/app/admin/ConfirmDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { widgetGreeting } from "@replyra/shared/widget-greeting"
import { Check, Copy, Globe, Loader2, Plus, QrCode, Trash2, TriangleAlert } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

type Widget = {
  id: string
  agentId: string
  publicKey: string
  allowedOrigins: string
  greeting: string
  accentColor: string
  title: string
  status: string
  /** Записи списка доменов, в которых сервер не узнал адрес сайта. */
  invalidOrigins?: string[]
}
type Agent = { id: string; name: string; language: string }

export default function WidgetConnect() {
  const t = useTranslations("connect.widget")
  const tc = useTranslations("common")
  const [widgets, setWidgets] = useState<Widget[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [embedUrl, setEmbedUrl] = useState("")
  const [agentId, setAgentId] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  // Пустой список после сбоя — не «виджета нет»: раньше при ошибке API
  // владелец видел «Сначала нужен агент» и форму создания второго виджета.
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading")
  const [copied, setCopied] = useState("")
  const [origins, setOrigins] = useState<Record<string, string>>({})
  const [savedId, setSavedId] = useState("")
  // Непонятные записи в «Разрешённых доменах» — по виджету, у самого поля.
  // Раньше «мой магазин пекарня» сохранялся молча, предупреждение о пустом
  // списке пропадало, а сервер считал список пустым и пускал любой сайт.
  const [badOrigins, setBadOrigins] = useState<Record<string, string[]>>({})
  // Удаление — через подтверждение: код на сайте клиента перестаёт работать
  // сразу, а новый виджет получает другой ключ. Раньше хватало одного
  // промаха по корзине.
  const [removeId, setRemoveId] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState("")

  // Единственного агента подставляем сами: выбор из одного варианта — это не
  // выбор, а лишний клик, на котором подключение канала и останавливалось.
  useEffect(() => {
    if (agents.length === 1 && !agentId) setAgentId(agents[0].id)
  }, [agents, agentId])

  async function refresh() {
    const [a, w] = await Promise.all([api.agents.get(), api.widgets.get()])
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name, language: x.language })))
    if (w.data) {
      setWidgets(w.data.widgets as Widget[])
      setEmbedUrl(w.data.embedUrl)
      setOrigins(
        Object.fromEntries((w.data.widgets as Widget[]).map((x) => [x.id, x.allowedOrigins])),
      )
      // Список, сохранённый до серверной проверки, мог остаться с мусором —
      // такой виджет закрыт, и владелец должен увидеть почему сразу.
      setBadOrigins(
        Object.fromEntries((w.data.widgets as Widget[]).map((x) => [x.id, x.invalidOrigins ?? []])),
      )
    }
    setLoadState(a.data && w.data ? "ready" : "failed")
  }

  function load() {
    refresh().catch(() => setLoadState("failed"))
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    load()
  }, [])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!agentId) return
    setLoading(true)
    try {
      const { error: reqError } = await api.widgets.post({ agentId })
      if (reqError) {
        setError(t("errCreate"))
        return
      }
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  async function saveOrigins(id: string) {
    setError("")
    const { error: reqError } = await api
      .widgets({ id })
      .patch({ allowedOrigins: origins[id] ?? "" })
    if (reqError) {
      const body = reqError.value as { error?: string; invalid?: string[] } | undefined
      if (body?.error === "invalid_origins" && body.invalid?.length) {
        setBadOrigins((prev) => ({ ...prev, [id]: body.invalid ?? [] }))
        return
      }
      setError(t("errSave"))
      return
    }
    setSavedId(id)
    setTimeout(() => setSavedId(""), 2000)
    await refresh()
  }

  async function remove(id: string) {
    setError("")
    setRemoveError("")
    setRemoving(true)
    try {
      const { error: reqError } = await api.widgets({ id }).delete()
      if (reqError) {
        setRemoveError(t("errDelete"))
        return
      }
      setRemoveId(null)
      await refresh()
    } catch {
      setRemoveError(t("errDelete"))
    } finally {
      setRemoving(false)
    }
  }

  function snippet(w: Widget) {
    return `<script src="${embedUrl}" data-key="${w.publicKey}" async></script>`
  }

  async function copy(w: Widget) {
    try {
      await navigator.clipboard.writeText(snippet(w))
      setCopied(w.id)
      setTimeout(() => setCopied(""), 2000)
    } catch {
      setError(t("errCopy"))
    }
  }

  return (
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-primary/15 grid place-items-center text-primary">
          <Globe className="h-5 w-5" strokeWidth={1.5} />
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

      {loadState === "ready" && widgets.length === 0 && (
        <form onSubmit={create} className="mb-4 flex flex-wrap gap-2.5">
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            aria-label={t("agentPh")}
            className="min-w-[10rem] flex-1 basis-48 cursor-pointer h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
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
            disabled={loading || !agentId}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("create")}
          </button>
        </form>
      )}

      {error && <p className="text-xs text-destructive mb-3">{error}</p>}

      <div className="space-y-4">
        {widgets.map((w) => (
          <div key={w.id} className="rounded-2xl border bg-background/60 p-4 sm:p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">{t("snippetLabel")}</p>
                <p className="text-xs text-muted-foreground">{t("snippetHint")}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRemoveError("")
                  setRemoveId(w.id)
                }}
                className="-m-2 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/[0.06] hover:text-destructive"
                aria-label={t("remove")}
              >
                <Trash2 className="size-4" />
              </button>
            </div>

            {/* Код виден целиком — с переносом, а не обрезан по краю: владелец
                сверяет его глазами с тем, что вставил на сайт. */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start">
              <code className="block min-w-0 flex-1 rounded-[14px] border bg-card px-4 py-3 font-mono text-[13px] leading-relaxed break-all whitespace-pre-wrap text-foreground">
                {snippet(w)}
              </code>
              <Button type="button" variant="outline" onClick={() => copy(w)} className="shrink-0">
                {copied === w.id ? (
                  <>
                    <Check className="text-success" /> {t("copied")}
                  </>
                ) : (
                  <>
                    <Copy /> {t("copy")}
                  </>
                )}
              </Button>
            </div>

            {/* Тот же чат — отдельной страницей: на неё ведёт QR-табличка. */}
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
              <QrCode className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 basis-56 text-sm text-foreground/80">
                {t("qrPitch")}
              </span>
              <Button asChild variant="outline" size="sm">
                <Link href={`/app/qr?widget=${w.id}`}>{t("qrOpen")}</Link>
              </Button>
            </div>

            <WidgetAccent
              widget={w}
              title={w.title || agents.find((a) => a.id === w.agentId)?.name || "Chat"}
              greeting={widgetGreeting(
                w.greeting,
                agents.find((a) => a.id === w.agentId)?.language ?? "uz",
              )}
            />

            <div className="mt-5">
              <label
                htmlFor={`origins-${w.id}`}
                className="mb-1.5 block text-[13px] font-semibold text-foreground/80"
              >
                {t("originsLabel")}
              </label>
              <div className="flex flex-wrap gap-2.5">
                <Input
                  id={`origins-${w.id}`}
                  value={origins[w.id] ?? ""}
                  onChange={(e) => {
                    setOrigins({ ...origins, [w.id]: e.target.value })
                    // Ошибка относилась к прежнему тексту — владелец уже правит.
                    setBadOrigins((prev) => ({ ...prev, [w.id]: [] }))
                  }}
                  aria-invalid={(badOrigins[w.id]?.length ?? 0) > 0 || undefined}
                  aria-describedby={
                    (badOrigins[w.id]?.length ?? 0) > 0 ? `origins-error-${w.id}` : undefined
                  }
                  placeholder="https://example.uz"
                  className="min-w-[10rem] flex-1 basis-48"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => saveOrigins(w.id)}
                  className="h-12"
                >
                  {savedId === w.id ? t("saved") : t("save")}
                </Button>
              </div>
              {(badOrigins[w.id]?.length ?? 0) > 0 && (
                <p
                  id={`origins-error-${w.id}`}
                  role="alert"
                  className="mt-2 flex items-start gap-1.5 text-[13px] leading-snug text-destructive"
                >
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                  {t("errOriginsInvalid", { list: badOrigins[w.id].join(", ") })}
                </p>
              )}
              {!(origins[w.id] ?? "").trim() && (
                <p className="mt-2 flex items-start gap-1.5 text-[13px] leading-snug text-warning">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                  {t("originsWarning")}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={removeId !== null}
        title={t("confirmRemoveTitle")}
        description={t("confirmRemoveDesc")}
        confirmLabel={t("remove")}
        destructive
        busy={removing}
        error={removeError}
        onConfirm={() => removeId && void remove(removeId)}
        onCancel={() => setRemoveId(null)}
      />
    </div>
  )
}

const ACCENTS = [
  ["ink", "#121613"],
  ["green", "#1f7a4a"],
  ["blue", "#2563eb"],
  ["violet", "#7c3aed"],
  ["red", "#dc2626"],
  ["orange", "#ea580c"],
  ["gold", "#c9962e"],
] as const

/** Та же формула, что в скрипте виджета (embed.ts → ink): на светлом цвете текст тёмный. */
function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return "#fff"
  const n = Number.parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#111" : "#fff"
}

/**
 * Цвет виджета — под сайт клиента. Раньше цвет задавался только через API, и
 * на любом сайте висела золотая кнопка прежнего дизайна Replyra. Готовые
 * цвета + свой; рядом — как это выглядит на сайте.
 */
function WidgetAccent({
  widget,
  title,
  greeting,
}: {
  widget: Widget
  title: string
  /** Приветствие, которое реально увидит посетитель: на языке агента. */
  greeting: string
}) {
  const t = useTranslations("connect.widget")
  const [color, setColor] = useState(widget.accentColor)
  const [state, setState] = useState<"idle" | "saved" | "error">("idle")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fg = inkOn(color)
  const custom = !ACCENTS.some(([, hex]) => hex === color.toLowerCase())

  async function save(next: string) {
    const { error } = await api.widgets({ id: widget.id }).patch({ accentColor: next })
    setState(error ? "error" : "saved")
  }

  // Палитра браузера шлёт цвет на каждое движение мыши — сохраняем, когда
  // человек остановился, а не сотней запросов подряд.
  function pick(next: string, settle = false) {
    setColor(next)
    setState("idle")
    if (timer.current) clearTimeout(timer.current)
    if (settle) timer.current = setTimeout(() => void save(next), 500)
    else void save(next)
  }

  const ring = "ring-2 ring-foreground ring-offset-2 ring-offset-background"
  return (
    <div className="mt-5">
      <p id={`accent-${widget.id}`} className="text-[13px] font-semibold text-foreground/80">
        {t("accentLabel")}
      </p>
      <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{t("accentHint")}</p>
      <fieldset
        aria-labelledby={`accent-${widget.id}`}
        className="mt-3 flex min-w-0 flex-wrap items-center gap-2.5"
      >
        {ACCENTS.map(([key, hex]) => {
          const on = color.toLowerCase() === hex
          return (
            <label key={key} title={t(`colors.${key}`)} className="relative">
              <input
                type="radio"
                name={`accent-${widget.id}`}
                value={hex}
                checked={on}
                onChange={() => pick(hex)}
                aria-label={t(`colors.${key}`)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  "grid size-10 cursor-pointer place-items-center rounded-full transition-transform hover:scale-105 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2",
                  on && ring,
                )}
                style={{ background: hex, color: inkOn(hex) }}
              >
                {on && <Check className="size-4" aria-hidden />}
              </span>
            </label>
          )
        })}
        <label
          title={t("accentCustom")}
          className={cn(
            "relative grid size-10 cursor-pointer place-items-center rounded-full border-[1.5px] border-dashed border-input text-muted-foreground transition-transform hover:scale-105",
            custom && `border-solid border-transparent ${ring}`,
          )}
          style={custom ? { background: color, color: fg } : undefined}
        >
          {custom ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Plus className="size-4" aria-hidden />
          )}
          <span className="sr-only">{t("accentCustom")}</span>
          <input
            type="color"
            value={color}
            onChange={(e) => pick(e.target.value, true)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </fieldset>

      <p className="mt-4 text-[12px] font-semibold text-muted-foreground">{t("previewTitle")}</p>
      {/* Цвета — как у самого виджета на светлом сайте (embed.ts). */}
      <div className="mt-2 flex items-end gap-3" aria-hidden>
        <div className="w-64 max-w-full overflow-hidden rounded-2xl border border-[#e9e9e9] bg-white text-[13px] text-[#111] shadow-sm">
          <div
            className="truncate px-3.5 py-2.5 font-semibold"
            style={{ background: color, color: fg }}
          >
            {title}
          </div>
          <div className="flex flex-col gap-2 bg-[#fafafa] p-3">
            <span className="max-w-[85%] self-start rounded-[14px] rounded-bl-[4px] border border-[#e9e9e9] bg-white px-3 py-1.5">
              {greeting}
            </span>
            <span
              className="max-w-[85%] self-end rounded-[14px] rounded-br-[4px] px-3 py-1.5"
              style={{ background: color, color: fg }}
            >
              {t("previewCustomer")}
            </span>
          </div>
        </div>
        <span
          className="grid size-12 shrink-0 place-items-center rounded-full text-xl shadow-md"
          style={{ background: color, color: fg }}
        >
          💬
        </span>
      </div>
      {state === "saved" && <p className="mt-2 text-[13px] text-link">{t("accentSaved")}</p>}
      {state === "error" && <p className="mt-2 text-[13px] text-destructive">{t("errAccent")}</p>}
    </div>
  )
}
