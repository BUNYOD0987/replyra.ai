"use client"

import { api } from "@/lib/api"
import {
  ArrowRight,
  Check,
  Clapperboard,
  Download,
  Film,
  ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Type,
  X,
} from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

type StudioJob = {
  id: string
  kind: string
  status: string
  model: string
  prompt: string
  imageUrl: string | null
  resultUrl: string | null
  error: string | null
  createdAt: Date
}

type StudioModelInfo = {
  id: string
  kind: string
  tab: string
  label: { ru: string; en: string; uz: string }
  needsImage: boolean
  durations: readonly string[]
  aspectRatios: readonly string[]
  supportsNegative: boolean
  imageField?: string
}

type StudioStatus = {
  ready: boolean
  models: StudioModelInfo[]
}

const RUNNING = new Set(["queued", "running"])

const TABS = [
  { id: "imageToVideo", icon: Film, labelKey: "tabI2V" },
  { id: "textToVideo", icon: Type, labelKey: "tabT2V" },
  { id: "textToImage", icon: ImageIcon, labelKey: "tabT2I" },
  { id: "imageToImage", icon: Pencil, labelKey: "tabI2I" },
] as const

/* ── Выбор модели: поиск + список. 113 моделей в нативном select не живут ── */

function ModelPicker({
  models,
  value,
  onChange,
  locale,
  label,
  searchPlaceholder,
}: {
  models: StudioModelInfo[]
  value: StudioModelInfo | undefined
  onChange: (id: string) => void
  locale: string
  label: string
  searchPlaceholder: string
}) {
  const t = useTranslations("studioB")
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const ref = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const labelOf = useCallback(
    (m: StudioModelInfo) => m.label[locale as "ru" | "en" | "uz"] ?? m.label.ru,
    [locale],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return models
    return models.filter(
      (m) => labelOf(m).toLowerCase().includes(q) || m.id.toLowerCase().includes(q),
    )
  }, [models, query, labelOf])

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus()
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <span className="mb-1.5 block text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
        {label}
      </span>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v)
          setQuery("")
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 rounded-[14px] border bg-background px-3.5 py-3 text-left text-sm font-semibold transition-colors ${
          open ? "border-ring ring-2 ring-ring/25" : "border-border hover:border-foreground/25"
        }`}
      >
        <span className="min-w-0 truncate">{value ? labelOf(value) : "—"}</span>
        <Clapperboard
          className={`h-4 w-4 flex-none text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div className="absolute z-50 mt-2 w-full overflow-hidden rounded-[16px] border border-border bg-popover shadow-lg">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
            <Search className="h-4 w-4 flex-none text-muted-foreground" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul className="max-h-72 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                {t("noModels")}
              </li>
            ) : (
              filtered.map((m) => {
                const active = m.id === value?.id
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      aria-selected={active}
                      onClick={() => {
                        onChange(m.id)
                        setOpen(false)
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-3 py-2.5 text-left text-sm transition-colors ${
                        active ? "bg-primary/10 font-semibold text-foreground" : "hover:bg-muted"
                      }`}
                    >
                      <span className="min-w-0 truncate">{labelOf(m)}</span>
                      {active ? <Check className="h-4 w-4 flex-none text-primary" /> : null}
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/* ── Чипы выбора (длительность / формат) ── */

function ChipGroup({
  options,
  value,
  onChange,
  format,
  formatLabel,
}: {
  options: readonly string[]
  value: string
  onChange: (v: string) => void
  format: (v: string) => string
  formatLabel?: boolean
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const active = opt === value
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            aria-pressed={active}
            className={`flex items-center gap-1.5 rounded-[10px] border px-3 py-2 text-sm font-semibold transition-all ${
              active
                ? "border-foreground bg-foreground text-background shadow-sm"
                : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
            }`}
          >
            {formatLabel ? (
              <span
                aria-hidden
                className="block border-[1.5px] border-current opacity-80"
                style={{
                  width: opt.includes("9:") ? 12 : opt === "1:1" ? 16 : 22,
                  height: opt === "9:16" || opt === "3:4" ? 20 : opt === "1:1" ? 16 : 13,
                  borderRadius: 3,
                }}
              />
            ) : null}
            {format(opt)}
          </button>
        )
      })}
    </div>
  )
}

/**
 * AI Studio: полный набор генераций — видео из фото, видео из текста,
 * картинки из описания и редактирование фото. Форма подстраивается под
 * модель; галерея сама обновляется, пока есть активные генерации.
 */
export default function StudioBoard({
  initialJobs,
  status,
}: {
  initialJobs: StudioJob[]
  status: StudioStatus
}) {
  const t = useTranslations("studioB")
  const locale = useLocale()
  const [tab, setTab] = useState<string>("imageToVideo")
  const [jobs, setJobs] = useState<StudioJob[]>(initialJobs)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [prompt, setPrompt] = useState("")
  const [negative, setNegative] = useState("")
  const [modelId, setModelId] = useState<string | null>(null)
  const [duration, setDuration] = useState<string>("")
  const [aspect, setAspect] = useState<string>("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const models = useMemo(() => status.models.filter((m) => m.tab === tab), [status.models, tab])
  const model = useMemo(() => models.find((m) => m.id === modelId) ?? models[0], [models, modelId])
  const labelOf = useCallback(
    (m: StudioModelInfo) => m.label[locale as "ru" | "en" | "uz"] ?? m.label.ru,
    [locale],
  )

  // Смена вкладки/модели — сброс опций на первые допустимые.
  useEffect(() => {
    if (model) {
      setModelId(model.id)
      setDuration(model.durations[0] ?? "")
      setAspect(model.aspectRatios[0] ?? "")
    }
  }, [model])

  // Пока есть активные генерации — опрашиваем список.
  useEffect(() => {
    if (!jobs.some((j) => RUNNING.has(j.status))) return
    const timer = setInterval(async () => {
      const { data, error } = await api.studio.jobs.get()
      if (!error && data) setJobs(data as unknown as StudioJob[])
    }, 5000)
    return () => clearInterval(timer)
  }, [jobs])

  const pickFile = useCallback(
    async (file: File) => {
      setError("")
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        setError(t("badImageType"))
        return
      }
      if (file.size > 5 * 1024 * 1024) {
        setError(t("imageTooBig"))
        return
      }
      setUploading(true)
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(new Error("read failed"))
          reader.readAsDataURL(file)
        })
        const { data, error: apiError } = await api.studio.images.post({ dataUrl })
        if (apiError || !data || "error" in data) {
          const message = data && "error" in data ? String(data.error) : t("uploadFailed")
          throw new Error(message)
        }
        setImageUrl(data.url)
        setImagePreview(dataUrl)
      } catch (e) {
        setError(e instanceof Error ? e.message : t("uploadFailed"))
      } finally {
        setUploading(false)
      }
    },
    [t],
  )

  function needsImage(): boolean {
    return model?.needsImage ?? false
  }

  async function submit() {
    if (!model) return
    if (needsImage() && !imageUrl) {
      setError(t("needImage"))
      return
    }
    if (prompt.trim().length < 3) {
      setError(t("needPrompt"))
      return
    }
    setBusy(true)
    setError("")
    try {
      const { data, error: apiError } = await api.studio.jobs.post({
        model: model.id,
        prompt: prompt.trim(),
        imageUrl: imageUrl ?? undefined,
        duration: model.durations[0] ? duration : undefined,
        aspectRatio: model.aspectRatios[0] ? aspect : undefined,
        negativePrompt: model.supportsNegative && negative.trim() ? negative.trim() : undefined,
      })
      if (apiError || !data || "error" in data) {
        const message = data && "error" in data ? String(data.error) : t("submitFailed")
        throw new Error(message)
      }
      setJobs((prev) => [data as unknown as StudioJob, ...prev])
      setPrompt("")
      setNegative("")
      setImagePreview(null)
      setImageUrl(null)
      if (fileRef.current) fileRef.current.value = ""
    } catch (e) {
      setError(e instanceof Error ? e.message : t("submitFailed"))
    } finally {
      setBusy(false)
    }
  }

  if (!status.ready) {
    return (
      <div className="rounded-[24px] border border-border bg-card p-10 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
          <Clapperboard className="h-6 w-6" />
        </span>
        <p className="mt-4 text-[15px] font-bold">{t("notReadyTitle")}</p>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          {t("notReady")}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Вкладки — сегмент-контрол */}
      <div className="flex flex-wrap gap-1.5 rounded-[16px] border border-border bg-muted/40 p-1.5">
        {TABS.map(({ id, icon: Icon, labelKey }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id)
                setModelId(null)
                setImagePreview(null)
                setImageUrl(null)
                setError("")
              }}
              aria-pressed={active}
              className={`flex flex-1 items-center justify-center gap-2 rounded-[12px] px-3 py-2.5 text-sm font-bold whitespace-nowrap transition-all ${
                active
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? "text-primary" : ""}`} />
              {t(labelKey)}
            </button>
          )
        })}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[400px_1fr]">
        {/* Форма — градиентная рамка */}
        <div className="rounded-[24px] bg-gradient-to-b from-primary/15 via-primary/5 to-transparent p-px lg:sticky lg:top-4">
          <div className="rounded-[23px] bg-card p-5 sm:p-6">
            {needsImage() ? (
              <>
                <button
                  type="button"
                  aria-label={t("uploadHint")}
                  onClick={() => fileRef.current?.click()}
                  className="group relative flex h-48 w-full cursor-pointer items-center justify-center overflow-hidden rounded-[18px] border border-dashed border-border bg-muted/30 text-left transition-all hover:border-primary/60 hover:bg-primary/5"
                >
                  {uploading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  ) : imagePreview ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imagePreview} alt="" className="h-full w-full object-cover" />
                      <span className="absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/20" />
                      <span className="absolute right-2.5 top-2.5 rounded-full bg-black/60 p-1.5 text-white backdrop-blur transition-opacity group-hover:opacity-100">
                        <X className="h-4 w-4" />
                      </span>
                    </>
                  ) : (
                    <span className="flex flex-col items-center gap-2.5 text-muted-foreground">
                      <span className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary transition-transform group-hover:scale-110">
                        <Plus className="h-5 w-5" />
                      </span>
                      <span className="text-sm font-semibold">{t("uploadHint")}</span>
                      <span className="text-xs">JPEG · PNG · WebP · 5 МБ</span>
                    </span>
                  )}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void pickFile(f)
                  }}
                />
              </>
            ) : null}

            <div className="mt-5">
              <span className="mb-1.5 block text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                {t("promptLabel")}
              </span>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  model?.kind === "video"
                    ? tab === "textToVideo"
                      ? t("promptVideoText")
                      : t("promptVideoImage")
                    : tab === "imageToImage"
                      ? t("promptEditImage")
                      : t("promptImageText")
                }
                rows={3}
                className="w-full resize-none rounded-[14px] border border-border bg-background px-3.5 py-3 text-sm leading-relaxed outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/25"
                maxLength={2000}
              />
            </div>

            {model?.supportsNegative ? (
              <input
                value={negative}
                onChange={(e) => setNegative(e.target.value)}
                placeholder={t("negativePlaceholder")}
                className="mt-3 w-full rounded-[14px] border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/25"
                maxLength={500}
              />
            ) : null}

            {model && model.durations.length > 0 ? (
              <div className="mt-4">
                <span className="mb-1.5 block text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  {t("duration")}
                </span>
                <ChipGroup
                  options={model.durations}
                  value={duration}
                  onChange={setDuration}
                  format={(v) => t("seconds", { n: v })}
                />
              </div>
            ) : null}

            {model && model.aspectRatios.length > 0 ? (
              <div className="mt-4">
                <span className="mb-1.5 block text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  {t("aspect")}
                </span>
                <ChipGroup
                  options={model.aspectRatios}
                  value={aspect}
                  onChange={setAspect}
                  format={(v) => v}
                  formatLabel
                />
              </div>
            ) : model?.kind === "video" && needsImage() ? (
              <p className="mt-4 text-xs text-muted-foreground">{t("frameHint")}</p>
            ) : null}

            <div className="mt-4">
              <ModelPicker
                models={models}
                value={model}
                onChange={(id) => setModelId(id)}
                locale={locale}
                label={t("model")}
                searchPlaceholder={t("searchModels")}
              />
            </div>

            {error ? (
              <p className="mt-3 rounded-[12px] border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            ) : null}

            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || uploading || (needsImage() && !imageUrl)}
              className="group mt-5 flex w-full items-center justify-center gap-2 rounded-[14px] bg-gradient-to-br from-gold to-gold-deep px-4 py-3.5 text-[15px] font-extrabold text-white shadow-[var(--shadow-glow-gold)] transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-40 disabled:shadow-none"
            >
              {busy ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <Sparkles className="h-4.5 w-4.5 transition-transform group-hover:scale-110" />
              )}
              {busy ? t("submitting") : t("submit")}
              {!busy ? (
                <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-0.5" />
              ) : null}
            </button>
            <p className="mt-2.5 text-center text-xs text-muted-foreground">{t("costHint")}</p>
          </div>
        </div>

        {/* Галерея */}
        <div>
          {jobs.length === 0 ? (
            <div className="grid place-items-center rounded-[24px] border border-dashed border-border bg-card/50 p-14 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
                <Sparkles className="h-6 w-6" />
              </span>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
                {t("empty")}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {jobs.map((job) => {
                const jobModel = status.models.find((m) => m.id === job.model)
                const running = RUNNING.has(job.status)
                const done = job.status === "done" && job.resultUrl
                const wide = job.kind === "video" && done
                return (
                  <div
                    key={job.id}
                    className={`overflow-hidden rounded-[20px] border border-border bg-card transition-shadow hover:shadow-md ${
                      wide ? "sm:col-span-2" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3.5 p-4">
                      {job.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={job.imageUrl}
                          alt=""
                          className="h-14 w-14 flex-none rounded-[12px] object-cover"
                        />
                      ) : (
                        <div className="grid h-14 w-14 flex-none place-items-center rounded-[12px] bg-muted">
                          {job.kind === "video" ? (
                            <Film className="h-5 w-5 text-muted-foreground" />
                          ) : (
                            <ImageIcon className="h-5 w-5 text-muted-foreground" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm leading-snug font-medium">
                          {job.prompt}
                        </p>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {jobModel ? labelOf(jobModel) : job.model} ·{" "}
                          {new Date(job.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex-none">
                        {running ? (
                          <span className="flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            {t("generating")}
                          </span>
                        ) : done ? (
                          <a
                            href={job.resultUrl ?? "#"}
                            download
                            className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-muted"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {t("download")}
                          </a>
                        ) : (
                          <span
                            className="rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-bold text-destructive"
                            title={job.error ?? undefined}
                          >
                            {t("failed")}
                          </span>
                        )}
                      </div>
                    </div>
                    {done ? (
                      job.kind === "video" ? (
                        <video
                          src={job.resultUrl ?? undefined}
                          controls
                          playsInline
                          className="w-full bg-black"
                          preload="metadata"
                        >
                          <track kind="captions" />
                        </video>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={job.resultUrl ?? undefined}
                          alt={job.prompt}
                          className="w-full transition-transform duration-500 hover:scale-[1.01]"
                          loading="lazy"
                        />
                      )
                    ) : running ? (
                      <div className="studio-shimmer mx-4 mb-4 h-40 rounded-[14px] sm:mx-5" />
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
