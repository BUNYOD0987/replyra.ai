"use client"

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
    <div className="rounded-2xl border bg-card shadow-xs p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-primary/15 grid place-items-center text-primary">
          <Globe className="h-5 w-5" strokeWidth={1.5} />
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

      {widgets.length === 0 && (
        <form onSubmit={create} className="flex flex-col sm:flex-row gap-2 mb-4">
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            className="h-10 flex-1 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 cursor-pointer"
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
            className="h-10 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all duration-300 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("create")}
          </button>
        </form>
      )}

      {error && <p className="text-[11px] text-destructive mb-3">{error}</p>}

      <div className="space-y-4">
        {widgets.map((w) => (
          <div key={w.id} className="rounded-lg border border-border bg-accent/40 p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">{t("snippetLabel")}</p>
                <p className="text-[11px] text-muted-foreground">{t("snippetHint")}</p>
              </div>
              <button
                type="button"
                onClick={() => remove(w.id)}
                className="text-muted-foreground transition-colors duration-300 hover:text-destructive"
                aria-label={t("remove")}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-start gap-2">
              <code className="flex-1 overflow-x-auto rounded-md bg-background px-3 py-2 font-mono text-[11px] text-foreground">
                {snippet(w)}
              </code>
              <button
                type="button"
                onClick={() => copy(w)}
                className="h-9 shrink-0 rounded-lg border border-border px-3 text-xs text-foreground transition-colors hover:bg-accent flex items-center gap-1.5"
              >
                {copied === w.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-success" /> {t("copied")}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> {t("copy")}
                  </>
                )}
              </button>
            </div>

            <div className="mt-4">
              <label
                htmlFor={`origins-${w.id}`}
                className="mb-1 block text-[11px] font-medium text-foreground/80"
              >
                {t("originsLabel")}
              </label>
              <div className="flex gap-2">
                <input
                  id={`origins-${w.id}`}
                  value={origins[w.id] ?? ""}
                  onChange={(e) => setOrigins({ ...origins, [w.id]: e.target.value })}
                  placeholder="https://example.uz"
                  className="h-9 flex-1 rounded-lg bg-background border border-border px-3 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/40"
                />
                <button
                  type="button"
                  onClick={() => saveOrigins(w.id)}
                  className="h-9 rounded-lg border border-border px-3 text-xs text-foreground transition-colors hover:bg-accent"
                >
                  {savedId === w.id ? t("saved") : t("save")}
                </button>
              </div>
              {!(origins[w.id] ?? "").trim() && (
                <p className="mt-2 flex items-start gap-1.5 text-[11px] text-warning">
                  <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />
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
