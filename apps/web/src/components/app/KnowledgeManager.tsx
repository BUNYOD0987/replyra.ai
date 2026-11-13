"use client"

import ConfirmDialog from "@/components/app/admin/ConfirmDialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Link, useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import { currentLoginPath } from "@/lib/session-expiry"
import { cn } from "@/lib/utils"
import { isPermanentIngestError } from "@replyra/shared/knowledge-errors"
import {
  AlignLeft,
  FileText,
  Globe,
  Link2,
  Loader2,
  MoreVertical,
  RefreshCw,
  Sheet,
  Upload,
} from "lucide-react"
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
type Tab = "file" | "text" | "url" | "site" | "sheet"

/** События страницы: «Добавить ответ» у пробела и «Загрузить файл» в шапке. */
export const KNOWLEDGE_ANSWER = "knowledge:answer"
export const KNOWLEDGE_UPLOAD = "knowledge:upload"
export const KNOWLEDGE_GAP_RESOLVED = "knowledge:gap-resolved"
export type AnswerDetail = { gapId: string; query: string }

const TYPE_ICON: Record<string, typeof FileText> = {
  file: FileText,
  text: AlignLeft,
  url: Link2,
  site: Globe,
  sheet: Sheet,
}

/**
 * Добавление знаний и список источников.
 *
 * Четыре способа добавить — вкладками одной карточки: раньше это были три
 * карточки разного веса, и «весь сайт» выглядел главным действием, хотя
 * чаще всего загружают прайс файлом.
 */
/** Что умеет читать воркер (apps/queue/src/services/ingest.ts → fileToText). */
const FILE_EXTS = ["pdf", "docx", "xlsx", "xlsm", "csv", "txt", "md"]
const FILE_ACCEPT = [
  ...FILE_EXTS.map((e) => `.${e}`),
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
  "text/markdown",
].join(",")
const MAX_FILE_BYTES = 10 * 1024 * 1024

/** Когда Google Таблицу сверяли в последний раз — из metaJson источника. */
function syncedAt(src: Source): Date | null {
  try {
    const raw = (JSON.parse(src.metaJson ?? "{}") as { syncedAt?: string }).syncedAt
    const at = raw ? new Date(raw) : null
    return at && !Number.isNaN(at.getTime()) ? at : null
  } catch {
    return null
  }
}

/** Код отказа воркера из metaJson источника; undefined — причины нет. */
function errorCode(src: Source): string | undefined {
  try {
    return (JSON.parse(src.metaJson ?? "{}") as { error?: string }).error
  } catch {
    return undefined
  }
}

export default function KnowledgeManager({
  onboardingAgentId = null,
}: {
  /** Из чек-листа: когда источник станет «готов», открыть песочницу этого агента. */
  onboardingAgentId?: string | null
}) {
  const tc = useTranslations("common")
  const t = useTranslations("knowledge")
  const router = useRouter()
  const [watchId, setWatchId] = useState<string | null>(null)
  const redirected = useRef(false)
  const [sources, setSources] = useState<Source[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [tab, setTab] = useState<Tab>("file")
  const [name, setName] = useState("")
  const [text, setText] = useState("")
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [addError, setAddError] = useState("")
  const [openChunks, setOpenChunks] = useState<Chunk[] | null>(null)
  // Источник, который владелец собирается удалить. Удаление необратимо и
  // уносит все фрагменты — раньше хватало одного пункта меню.
  const [removeSource, setRemoveSource] = useState<Source | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState("")
  // Пробел, на который сейчас пишут ответ: после сохранения закрываем его сами.
  const [answering, setAnswering] = useState<AnswerDetail | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  const refresh = useCallback(async (): Promise<Source[] | null> => {
    try {
      const { data, error } = await api.knowledge.sources.get()
      if (error) {
        // Сессия кончилась посреди работы: на вход не уводим — список
        // опрашивается фоном, и переход стёр бы набранный в поле текст.
        // Плашку «войдите снова» уже показал клиент API (SessionExpiredNotice).
        if (error.status === 401) return null
        if (error.status === 403) {
          window.location.assign(currentLoginPath())
          return null
        }
        setLoadError(true)
        return null
      }
      setLoadError(false)
      const list = data as Source[]
      setSources(list)
      return list
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true)
      return null
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Poll while anything is still processing.
  useEffect(() => {
    const pending = sources.some((s) => s.status === "pending" || s.status === "processing")
    if (!pending) return
    const timer = setInterval(() => {
      void refresh()
    }, 3000)
    return () => clearInterval(timer)
  }, [sources, refresh])

  useEffect(() => {
    function onAnswer(e: Event) {
      const detail = (e as CustomEvent<AnswerDetail>).detail
      setAnswering(detail)
      setTab("text")
      setName(detail.query)
      setAddError("")
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
      setTimeout(() => textRef.current?.focus({ preventScroll: true }), 350)
    }
    function onUpload() {
      setTab("file")
      fileRef.current?.click()
    }
    window.addEventListener(KNOWLEDGE_ANSWER, onAnswer)
    window.addEventListener(KNOWLEDGE_UPLOAD, onUpload)
    return () => {
      window.removeEventListener(KNOWLEDGE_ANSWER, onAnswer)
      window.removeEventListener(KNOWLEDGE_UPLOAD, onUpload)
    }
  }, [])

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
    if (code === "invalid_sheet_url") return t("errSheetLink")
    if (code === "invalid_name") return t("errInvalidName")
    if (code === "file_too_large") return t("errFileTooLarge")
    if (code === "empty_file") return t("errEmptyFile")
    return t("errAddFailed")
  }

  /** URL без схемы — самая частая опечатка: «example.uz» валидацию не проходит. */
  function normalizeUrl(raw: string): string {
    const v = raw.trim()
    return /^https?:\/\//i.test(v) ? v : `https://${v}`
  }

  async function run(op: () => Promise<{ error: unknown }>, onOk: () => void) {
    setBusy(true)
    setAddError("")
    const known = new Set(sources.map((s) => s.id))
    try {
      const { error } = await op()
      if (error) {
        setAddError(failed(error))
        return
      }
      onOk()
      const list = await refresh()
      // Чек-лист: не отпускать человека на панель. Ждём, пока воркер разберёт
      // файл, и открываем песочницу — там он впервые видит ответ по своему прайсу.
      if (onboardingAgentId && list) {
        const added = list.find((s) => !known.has(s.id))
        if (added && added.status !== "error") setWatchId(added.id)
      }
    } catch {
      setAddError(t("errAddFailed"))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!watchId || !onboardingAgentId || redirected.current) return
    const src = sources.find((s) => s.id === watchId)
    if (!src) return
    if (src.status === "error") {
      setWatchId(null)
      return
    }
    if (src.status !== "ready") return
    redirected.current = true
    router.push(`/app/agents/${onboardingAgentId}/playground?ask=1&from=onboarding`)
  }, [sources, watchId, onboardingAgentId, router])

  function addText() {
    if (!text.trim()) return
    const gap = answering
    void run(
      () =>
        api.knowledge.sources.text.post({
          name: name.trim() || t("textSourceName"),
          text: text.trim(),
        }),
      () => {
        setText("")
        setName("")
        setAnswering(null)
        // Ответ на вопрос из «О чём спрашивают» — вопрос закрыт: второй раз
        // отмечать «Добавил» вручную владелец не должен.
        if (gap) {
          void api.knowledge
            .gaps({ id: gap.gapId })
            .resolve.post()
            .catch(() => {})
          window.dispatchEvent(new CustomEvent(KNOWLEDGE_GAP_RESOLVED, { detail: gap.gapId }))
        }
      },
    )
  }

  function addUrl(site: boolean) {
    if (!url.trim()) return
    const target = normalizeUrl(url)
    void run(
      () =>
        site
          ? api.knowledge.sources.site.post({ url: target })
          : api.knowledge.sources.url.post({ url: target }),
      () => setUrl(""),
    )
  }

  /** Google Таблица по ссылке: агент читает лист и перечитывает его сам. */
  function addSheet() {
    if (!url.trim()) return
    void run(
      () => api.knowledge.sources.sheet.post({ url: normalizeUrl(url) }),
      () => setUrl(""),
    )
  }

  function addFile(file: File) {
    // Проверяем формат до отправки: иначе файл уезжал на сервер, стоял
    // «В обработке» и только потом краснел — без понятной причины.
    const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : ""
    if (ext === "doc" || ext === "xls") {
      setAddError(t("errLegacyOffice"))
      return
    }
    if (ext && !FILE_EXTS.includes(ext)) {
      setAddError(t("errFormat", { ext: `.${ext}` }))
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setAddError(t("errFileTooLarge"))
      return
    }
    if (file.size === 0) {
      setAddError(t("errEmptyFile"))
      return
    }
    void run(
      () => api.knowledge.sources.file.post({ file }),
      () => {},
    )
  }

  /**
   * Человеческая причина отказа. Раньше владелец видел красное «Ошибка» и не
   * мог узнать, что именно не так — недоступная ссылка, битый PDF или пустая
   * страница, — а значит и починить не мог.
   */
  function errorReason(src: Source): string {
    const code = errorCode(src)
    if (!code) return ""
    const known: Record<string, string> = {
      no_pages_read: t("errNoPages"),
      enqueue_failed: t("errEnqueue"),
      file_missing: t("errFileMissing"),
      no_text_extracted: t("errNoText"),
      unsupported_format: t("errUnsupported"),
      legacy_office: t("errLegacy"),
      file_unreadable: t("errUnreadable"),
      file_too_complex: t("errTooComplex"),
      sheet_not_public: t("errSheetNotPublic"),
      sheet_link_invalid: t("errSheetLink"),
    }
    // Незнакомый код (сбой сети, модели) — владельцу он ничего не скажет.
    return known[code] ?? t("errProcessing")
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
    setRemoveError("")
    setRemoving(true)
    try {
      const { error } = await api.knowledge.sources({ id }).delete()
      if (error) {
        setRemoveError(t("errRemove"))
        return
      }
      setRemoveSource(null)
      await refresh()
    } catch {
      setRemoveError(t("errRemove"))
    } finally {
      setRemoving(false)
    }
  }

  async function viewChunks(id: string) {
    const { data } = await api.knowledge.sources({ id }).chunks.get()
    setOpenChunks((data as Chunk[]) ?? [])
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: "file", label: t("tabFile") },
    { key: "text", label: t("tabText") },
    { key: "url", label: t("tabUrl") },
    { key: "site", label: t("tabSite") },
    { key: "sheet", label: t("tabSheet") },
  ]
  const typeLabel = (type: string) =>
    ({
      file: t("tabFile"),
      text: t("tabText"),
      url: t("tabUrl"),
      site: t("typeSite"),
      sheet: t("tabSheet"),
    })[type] ?? type

  return (
    <div className="flex flex-col gap-5">
      {watchId && onboardingAgentId && (
        <p className="rounded-[20px] border bg-card px-5 py-4 text-[15px] leading-normal text-foreground/80">
          {t("reading")}{" "}
          <Link
            href={`/app/agents/${onboardingAgentId}/playground?ask=1&from=onboarding`}
            className="font-bold text-link hover:underline"
          >
            {t("openPlayground")}
          </Link>
        </p>
      )}
      {/* ── Добавить знания ── */}
      <section
        ref={cardRef}
        id="add"
        className="flex scroll-mt-24 flex-col gap-4 rounded-[20px] border bg-card p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("addTitle")}</h2>
          <fieldset
            aria-label={t("tabsLabel")}
            className="min-w-0 flex max-w-full gap-0.5 overflow-x-auto rounded-full border bg-background/60 p-1"
          >
            {tabs.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={tab === x.key}
                onClick={() => {
                  setTab(x.key)
                  setAddError("")
                }}
                className={cn(
                  "h-9 shrink-0 rounded-full px-3.5 text-[13px] font-bold whitespace-nowrap transition-colors",
                  tab === x.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {x.label}
              </button>
            ))}
          </fieldset>
        </div>

        {tab === "file" && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              const f = e.dataTransfer.files?.[0]
              if (f) addFile(f)
            }}
            disabled={busy}
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed px-5 py-10 text-center transition-colors disabled:opacity-60",
              dragging
                ? "border-foreground bg-secondary"
                : "border-input hover:border-foreground/40",
            )}
          >
            {busy ? (
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            ) : (
              <Upload className="size-5 text-foreground" />
            )}
            <span className="text-base font-bold text-foreground">{t("dragDrop")}</span>
            <span className="text-sm text-muted-foreground">{t("formats")}</span>
          </button>
        )}

        {tab === "text" && (
          <div className="flex flex-col gap-3">
            {answering && <p className="text-sm text-foreground/75">{t("answerHint")}</p>}
            <Input
              id="knowledge-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("namePlaceholder")}
              aria-label={t("namePlaceholder")}
            />
            <Textarea
              id="knowledge-text"
              ref={textRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("textPlaceholder")}
              aria-label={t("textPlaceholder")}
              rows={5}
              className="min-h-32"
            />
            <Button className="self-start" onClick={addText} disabled={busy || !text.trim()}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              {t("add")}
            </Button>
          </div>
        )}

        {(tab === "url" || tab === "site") && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Input
                id="knowledge-url"
                type="url"
                inputMode="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t("urlPlaceholder")}
                aria-label={t("urlPlaceholder")}
                className="flex-1"
                onKeyDown={(e) => {
                  if (e.key === "Enter") addUrl(tab === "site")
                }}
              />
              <Button
                className="h-12"
                onClick={() => addUrl(tab === "site")}
                disabled={busy || !url.trim()}
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                {tab === "site" ? t("importSite") : t("addPage")}
              </Button>
            </div>
            <p className="text-[13px] text-muted-foreground">
              {tab === "site" ? t("importSiteHint") : t("urlHint")}
            </p>
          </div>
        )}

        {tab === "sheet" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Input
                id="knowledge-sheet"
                type="url"
                inputMode="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t("sheetPlaceholder")}
                aria-label={t("sheetPlaceholder")}
                className="flex-1"
                onKeyDown={(e) => {
                  if (e.key === "Enter") addSheet()
                }}
              />
              <Button className="h-12" onClick={addSheet} disabled={busy || !url.trim()}>
                {busy && <Loader2 className="size-4 animate-spin" />}
                {t("addSheet")}
              </Button>
            </div>
            <p className="text-[13px] text-muted-foreground">{t("sheetHint")}</p>
          </div>
        )}

        <input
          ref={fileRef}
          type="file"
          accept={FILE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) addFile(f)
            e.target.value = ""
          }}
        />

        {addError && (
          <p
            role="alert"
            className="rounded-[14px] bg-destructive/[0.08] px-3.5 py-3 text-sm font-medium text-destructive"
          >
            {addError}
          </p>
        )}
      </section>

      {/* ── Источники ── */}
      <section className="rounded-[20px] border bg-card px-5 pt-5 pb-2 sm:px-6">
        <h2 className="pb-3 text-lg font-extrabold tracking-[-0.02em]">
          {sources.length > 0 ? t("sourcesCount", { count: sources.length }) : t("sources")}
        </h2>
        {loadError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-[14px] bg-destructive/[0.08] px-3.5 py-3 text-sm font-medium text-destructive"
          >
            <span>{tc("loadError")}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="underline underline-offset-2"
            >
              {tc("retry")}
            </button>
          </div>
        )}
        {loaded && sources.length === 0 && !loadError && (
          <div className="flex flex-col items-center gap-1.5 border-t px-5 py-10 text-center">
            <FileText className="mb-1 size-6 text-muted-foreground" strokeWidth={1.5} />
            <div className="text-[15px] font-bold text-foreground">{t("empty")}</div>
            <p className="max-w-sm text-sm text-muted-foreground">{t("emptyHint")}</p>
          </div>
        )}
        <ul>
          {sources.map((s) => {
            const Icon = TYPE_ICON[s.type] ?? FileText
            const reason = s.status === "error" ? errorReason(s) : ""
            // У готовой таблицы на месте причины — когда её сверяли: владелец
            // правит цены в Google и должен видеть, что агент их уже прочитал.
            const synced = s.type === "sheet" && s.status === "ready" ? syncedAt(s) : null
            return (
              <li
                key={s.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-t py-3.5 md:grid-cols-[minmax(0,1.6fr)_6rem_10rem_minmax(0,1fr)_auto]"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className="size-[17px] shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate text-[15px] font-bold text-foreground">{s.name}</span>
                </span>
                <span className="hidden text-sm text-foreground/75 md:block">
                  {typeLabel(s.type)}
                </span>
                <span className="order-3 md:order-none">
                  <StatusChip status={s.status} />
                </span>
                <span className="order-4 min-w-0 text-[13px] leading-snug text-destructive md:order-none">
                  {reason}
                  {synced && (
                    <span className="text-muted-foreground">
                      {t("sheetSynced", {
                        time: synced.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                      })}
                    </span>
                  )}
                </span>
                <span className="row-span-2 flex justify-end md:row-span-1">
                  {/* Битый или пустой файл повтор не исправит — кнопка только
                      обещала бы то, чего не будет. Причина рядом говорит, что
                      сделать с самим файлом. */}
                  {s.status === "error" && !isPermanentIngestError(errorCode(s)) ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => reingest(s.id)}
                      disabled={busy}
                    >
                      <RefreshCw className="size-4" />
                      {t("retryIngest")}
                    </Button>
                  ) : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={t("actions")}>
                        <MoreVertical className="size-[18px]" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      {s.status === "ready" && (
                        <DropdownMenuItem onSelect={() => void viewChunks(s.id)}>
                          {t("viewChunks")}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => {
                          setRemoveError("")
                          setRemoveSource(s)
                        }}
                      >
                        {t("remove")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      <ConfirmDialog
        open={removeSource !== null}
        title={t("confirmRemoveTitle")}
        description={t("confirmRemoveDesc", { name: removeSource?.name ?? "" })}
        confirmLabel={t("remove")}
        destructive
        busy={removing}
        error={removeError}
        onConfirm={() => removeSource && void remove(removeSource.id)}
        onCancel={() => setRemoveSource(null)}
      />

      <Dialog open={openChunks !== null} onOpenChange={(o) => !o && setOpenChunks(null)}>
        <DialogContent className="max-w-2xl" closeLabel={t("close")}>
          <DialogHeader>
            <DialogTitle>{t("chunksCount", { count: openChunks?.length ?? 0 })}</DialogTitle>
          </DialogHeader>
          <div className="flex max-h-[60vh] flex-col gap-2.5 overflow-y-auto">
            {openChunks?.map((c) => (
              <div
                key={c.chunkIndex}
                className="rounded-[14px] border bg-background p-3 text-sm leading-relaxed text-foreground/85"
              >
                <span className="font-mono text-xs text-muted-foreground">#{c.chunkIndex}</span>{" "}
                {c.content}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function StatusChip({ status }: { status: string }) {
  const t = useTranslations("knowledge")
  const [tone, dot, label] =
    status === "ready"
      ? ["bg-online-soft text-link", "bg-online", t("status.indexed")]
      : status === "error"
        ? ["bg-destructive/10 text-destructive", "bg-destructive", t("status.failed")]
        : ["bg-brand/15 text-foreground", "bg-brand animate-pulse", t("status.processing")]
  return (
    <span
      className={`inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-xs font-bold whitespace-nowrap ${tone}`}
    >
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  )
}
