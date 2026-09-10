"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { Check, Copy, Globe, Loader2, Trash2, TriangleAlert } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Widget = {
  id: string
  agentId: string
  publicKey: string
  allowedOrigins: string
  greeting: string
  accentColor: string
  title: string
  status: string
}
type Agent = { id: string; name: string }

export default function WidgetConnect() {
  const t = useTranslations("connect.widget")
  const [widgets, setWidgets] = useState<Widget[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [embedUrl, setEmbedUrl] = useState("")
  const [agentId, setAgentId] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState("")
  const [origins, setOrigins] = useState<Record<string, string>>({})
  const [savedId, setSavedId] = useState("")

  // Единственного агента подставляем сами: выбор из одного варианта — это не
  // выбор, а лишний клик, на котором подключение канала и останавливалось.
  useEffect(() => {
    if (agents.length === 1 && !agentId) setAgentId(agents[0].id)
  }, [agents, agentId])

  async function refresh() {
    const [a, w] = await Promise.all([api.agents.get(), api.widgets.get()])
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })))
    if (w.data) {
      setWidgets(w.data.widgets as Widget[])
      setEmbedUrl(w.data.embedUrl)
      setOrigins(
        Object.fromEntries((w.data.widgets as Widget[]).map((x) => [x.id, x.allowedOrigins])),
      )
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {})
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
      setError(t("errSave"))
      return
    }
    setSavedId(id)
    setTimeout(() => setSavedId(""), 2000)
    await refresh()
  }

  async function remove(id: string) {
    setError("")
    const { error: reqError } = await api.widgets({ id }).delete()
    if (reqError) {
      setError(t("errDelete"))
      return
    }
    await refresh()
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

      {widgets.length === 0 && (
        <form onSubmit={create} className="mb-4 flex flex-wrap gap-2.5">
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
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
                onClick={() => remove(w.id)}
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

            <div className="mt-4">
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
                  onChange={(e) => setOrigins({ ...origins, [w.id]: e.target.value })}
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
    </div>
  )
}
