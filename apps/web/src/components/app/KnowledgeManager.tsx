"use client"

import { useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import { CheckCircle2, FileText, Link2, Loader2, Trash2, Upload, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useRef, useState } from "react"

type Source = {
  id: string
  type: string
  name: string
  status: string
  /** Причина ошибки лежит здесь — без неё красный статус ничего не объясняет. */
  metaJson?: string | null
  createdAt: string | Date
}
type Chunk = { chunkIndex: number; content: string }

export default function KnowledgeManager() {
  const tc = useTranslations("common")
  const t = useTranslations("knowledge")
  const router = useRouter()
  const [sources, setSources] = useState<Source[]>([])
  const [loadError, setLoadError] = useState(false)
  const [name, setName] = useState("")
  const [text, setText] = useState("")
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [addError, setAddError] = useState("")
  const [openChunks, setOpenChunks] = useState<Chunk[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    try {
      const { data, error } = await api.knowledge.sources.get()
      if (error) {
        // Session expired mid-use: send to login. Other errors: show state.
        if (error.status === 401 || error.status === 403) {
          router.push("/login")
          return
        }
        setLoadError(true)
        return
      }
      setLoadError(false)
      setSources(data as Source[])
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true)
    }
  }, [router])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Poll while anything is still processing.
  useEffect(() => {
    const pending = sources.some((s) => s.status === "pending" || s.status === "processing")
    if (!pending) return
    const t = setInterval(() => {
      void refresh()
    }, 3000)
    return () => clearInterval(t)
  }, [sources, refresh])

  /**
   * Разбор отказа API в человеческий текст.
   *
   * Eden не бросает на не-2xx: все четыре добавления игнорировали {error},
   * безусловно чистили поле ввода и звали refresh(). Человек вставлял ссылку,
   * поле пустело, список не менялся — источник «добавлен», а его нет.
   */
  function failed(error: unknown): string {
    const code = (error as { value?: { error?: string } } | undefined)?.value?.error
    if (code === "invalid_url") return t("errInvalidUrl")
    if (code === "invalid_name") return t("errInvalidName")
    if (code === "file_too_large") return t("errFileTooLarge")
    return t("errAddFailed")
  }

  /** URL без схемы — самая частая опечатка: «example.uz» валидацию не проходит. */
  function normalizeUrl(raw: string): string {
    const v = raw.trim()
    return /^https?:\/\//i.test(v) ? v : `https://${v}`
  }

  async function addText() {
    if (!text.trim()) return
    setBusy(true)
    setAddError("")
    try {
      const { error } = await api.knowledge.sources.text.post({
        name: name.trim() || t("textSourceName"),
        text: text.trim(),
      })
      if (error) {
        setAddError(failed(error))
        return
      }
      setText("")
      setName("")
      await refresh()
    } catch {
      setAddError(t("errAddFailed"))
    } finally {
      setBusy(false)
    }
  }

  async function addUrl() {
    if (!url.trim()) return
    setBusy(true)
    setAddError("")
    try {
      const { error } = await api.knowledge.sources.url.post({ url: normalizeUrl(url) })
      if (error) {
        setAddError(failed(error))
        return
      }
      setUrl("")
      await refresh()
    } catch {
      setAddError(t("errAddFailed"))
    } finally {
      setBusy(false)
    }
  }

  /** Import the whole site, not just the page that was typed. */
  async function addSite() {
    if (!url.trim()) return
    setBusy(true)
    setAddError("")
    try {
      const { error } = await api.knowledge.sources.site.post({ url: normalizeUrl(url) })
      if (error) {
        setAddError(failed(error))
        return
      }
      setUrl("")
      await refresh()
    } catch {
      setAddError(t("errAddFailed"))
    } finally {
      setBusy(false)
    }
  }

  async function addFile(file: File) {
    setBusy(true)
    setAddError("")
    try {
      const { error } = await api.knowledge.sources.file.post({ file })
      if (error) {
        setAddError(failed(error))
        return
      }
      await refresh()
    } catch {
      setAddError(t("errAddFailed"))
    } finally {
      setBusy(false)
    }
  }

  /**
   * Человеческая причина отказа. Раньше владелец видел красное «Ошибка» и не
   * мог узнать, что именно не так — недоступная ссылка, битый PDF или пустая
   * страница, — а значит и починить не мог.
   */
  function errorReason(src: Source): string {
    try {
      const meta = JSON.parse(src.metaJson ?? "{}") as { error?: string }
      const code = meta.error
      if (!code) return ""
      const known: Record<string, string> = {
        no_pages_read: t("errNoPages"),
        enqueue_failed: t("errEnqueue"),
        file_missing: t("errFileMissing"),
      }
      return known[code] ?? code
    } catch {
      return ""
    }
  }

  async function reingest(id: string) {
    setBusy(true)
    setAddError("")
    try {
      const { error } = await api.knowledge.sources({ id }).reingest.post()
      if (error) setAddError(t("errAddFailed"))
      await refresh()
    } catch {
      setAddError(t("errAddFailed"))
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    await api.knowledge.sources({ id }).delete()
    await refresh()
  }

  async function viewChunks(id: string) {
    const { data } = await api.knowledge.sources({ id }).chunks.get()
    setOpenChunks((data as Chunk[]) ?? [])
  }

  return (
    <div className="space-y-6">
      {addError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {addError}
        </p>
      )}
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive"
        >
          <span>{tc("loadError")}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            {tc("retry")}
          </button>
        </div>
      )}
      {/* Add sources */}
      <div className="grid md:grid-cols-[1.4fr_1fr] gap-4">
        <div className="rounded-2xl border bg-card shadow-xs p-5">
          <div className="text-sm font-medium text-foreground mb-3">{t("addText")}</div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("namePlaceholder")}
            className="w-full mb-2 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60"
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("textPlaceholder")}
            rows={4}
            className="w-full rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60 resize-none"
          />
          <button
            type="button"
            onClick={addText}
            disabled={busy || !text.trim()}
            className="mt-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
          >
            {t("add")}
          </button>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border bg-card shadow-xs p-5">
            <div className="flex items-center gap-2 mb-3 text-sm text-muted-foreground">
              <Link2 className="h-4 w-4" /> {t("viaUrl")}
            </div>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
              className="w-full mb-2 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={addSite}
                disabled={busy || !url.trim()}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
              >
                {t("importSite")}
              </button>
              <button
                type="button"
                onClick={addUrl}
                disabled={busy || !url.trim()}
                className="rounded-lg bg-accent/50 border border-border px-4 py-2 text-sm text-foreground hover:bg-accent disabled:opacity-40"
              >
                {t("addUrlOnly")}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">{t("importSiteHint")}</p>
          </div>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="w-full rounded-2xl bg-card shadow-xs p-5 border-dashed border-2 border-border flex flex-col items-center justify-center text-center hover:border-primary/40 disabled:opacity-40"
          >
            <Upload className="h-5 w-5 text-primary mb-2" />
            <span className="text-sm text-foreground">{t("uploadFile")}</span>
            <span className="text-xs text-muted-foreground">PDF, TXT, MD</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,text/plain,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) addFile(f)
              e.target.value = ""
            }}
          />
        </div>
      </div>

      {/* Sources list */}
      <div>
        <h3 className="text-base font-semibold text-foreground mb-3">{t("sources")}</h3>
        <div className="rounded-2xl border bg-card shadow-xs overflow-hidden">
          {sources.length === 0 && (
            <div className="flex flex-col items-center px-5 py-10 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl border border-border bg-accent/50 text-muted-foreground">
                <FileText className="h-5 w-5" strokeWidth={1.5} />
              </div>
              <div className="text-sm font-medium text-foreground">{t("empty")}</div>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">{t("emptyHint")}</p>
            </div>
          )}
          {sources.map((s, i) => (
            <div
              key={s.id}
              className={`flex items-center gap-4 px-5 py-4 ${
                i !== sources.length - 1 ? "border-b border-border" : ""
              }`}
            >
              <div className="h-9 w-9 rounded-lg bg-accent border border-border grid place-items-center text-muted-foreground">
                <FileText className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-foreground truncate">{s.name}</div>
                <div className="text-xs text-muted-foreground">
                  {s.type}
                  {s.status === "error" && errorReason(s) && (
                    <span className="ml-1.5 text-destructive">· {errorReason(s)}</span>
                  )}
                </div>
              </div>
              <StatusBadge status={s.status} />
              {s.status === "error" && (
                <button
                  type="button"
                  onClick={() => reingest(s.id)}
                  className="text-xs text-primary hover:underline"
                >
                  {t("retryIngest")}
                </button>
              )}
              {s.status === "ready" && (
                <button
                  type="button"
                  onClick={() => viewChunks(s.id)}
                  className="text-xs text-muted-foreground hover:text-primary"
                >
                  {t("viewChunks")}
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(s.id)}
                className="text-muted-foreground hover:text-red-400"
                aria-label={t("remove")}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Chunks modal */}
      {openChunks && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <div className="rounded-2xl border bg-card shadow-xs max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <span className="text-sm font-medium text-foreground">
                {t("chunksCount", { count: openChunks.length })}
              </span>
              <button type="button" onClick={() => setOpenChunks(null)} aria-label={t("close")}>
                <X className="h-5 w-5 text-muted-foreground" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-3">
              {openChunks.map((c) => (
                <div
                  key={c.chunkIndex}
                  className="rounded-lg border border-border bg-accent/50 p-3 text-xs text-foreground/80"
                >
                  <span className="text-muted-foreground">#{c.chunkIndex}</span> {c.content}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("knowledge")
  if (status === "ready")
    return (
      <span className="flex items-center gap-1.5 text-xs text-success">
        <CheckCircle2 className="h-3.5 w-3.5" /> {t("ready")}
      </span>
    )
  if (status === "error") return <span className="text-xs text-red-400">{t("error")}</span>
  return (
    <span className="flex items-center gap-1.5 text-xs text-primary">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("processing")}
    </span>
  )
}
