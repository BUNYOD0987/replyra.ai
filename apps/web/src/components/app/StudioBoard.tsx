"use client"

import { api } from "@/lib/api"
import {
  Clapperboard,
  Download,
  Film,
  ImageIcon,
  Loader2,
  Pencil,
  Plus,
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

/**
 * AI Studio: полный набор генераций — видео из фото, видео из текста,
 * картинки из описания и редактирование фото. Модели приходят из API
 * (реестр в @replyra/shared); форма подстраивается под выбранную модель.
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
  const label = useCallback(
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
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <Clapperboard className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{t("notReady")}</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Вкладки */}
      <div className="flex flex-wrap gap-2">
        {TABS.map(({ id, icon: Icon, labelKey }) => (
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
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === id
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            <Icon className="h-4 w-4" />
            {t(labelKey)}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        {/* Форма */}
        <div className="rounded-xl border border-border bg-card p-5">
          {needsImage() ? (
            <>
              <button
                type="button"
                aria-label={t("uploadHint")}
                onClick={() => fileRef.current?.click()}
                className="group relative flex h-44 w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40 text-left transition-colors hover:border-primary/50"
              >
                {uploading ? (
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                ) : imagePreview ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imagePreview} alt="" className="h-full w-full object-cover" />
                    <span className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <X className="h-4 w-4" />
                    </span>
                  </>
                ) : (
                  <span className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Plus className="h-6 w-6" />
                    <span className="text-sm">{t("uploadHint")}</span>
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
            className="mt-4 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
            maxLength={2000}
          />

          {model?.supportsNegative ? (
            <input
              value={negative}
              onChange={(e) => setNegative(e.target.value)}
              placeholder={t("negativePlaceholder")}
              className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
              maxLength={500}
            />
          ) : null}

          <div
            className={`mt-3 grid gap-3 ${model?.aspectRatios.length && model?.durations.length ? "grid-cols-2" : "grid-cols-1"}`}
          >
            {model && model.durations.length > 0 ? (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  {t("duration")}
                </span>
                <select
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-2 py-2 text-sm"
                >
                  {model.durations.map((d) => (
                    <option key={d} value={d}>
                      {t("seconds", { n: d })}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {model && model.aspectRatios.length > 0 ? (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  {t("aspect")}
                </span>
                <select
                  value={aspect}
                  onChange={(e) => setAspect(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-2 py-2 text-sm"
                >
                  {model.aspectRatios.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <label className="mt-3 block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("model")}
            </span>
            <select
              value={model?.id ?? ""}
              onChange={(e) => setModelId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-2 py-2 text-sm"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {label(m)}
                </option>
              ))}
            </select>
          </label>

          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || uploading || (needsImage() && !imageUrl)}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy ? t("submitting") : t("submit")}
          </button>
          <p className="mt-2 text-center text-xs text-muted-foreground">{t("costHint")}</p>
        </div>

        {/* Галерея */}
        <div className="space-y-4">
          {jobs.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              {t("empty")}
            </div>
          ) : (
            jobs.map((job) => {
              const jobModel = status.models.find((m) => m.id === job.model)
              return (
                <div
                  key={job.id}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  <div className="flex items-start gap-4 p-4">
                    {job.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={job.imageUrl}
                        alt=""
                        className="h-16 w-16 flex-none rounded-lg object-cover"
                      />
                    ) : (
                      <div className="grid h-16 w-16 flex-none place-items-center rounded-lg bg-muted">
                        {job.kind === "video" ? (
                          <Film className="h-5 w-5 text-muted-foreground" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-muted-foreground" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm">{job.prompt}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {jobModel ? label(jobModel) : job.model} ·{" "}
                        {new Date(job.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex-none">
                      {RUNNING.has(job.status) ? (
                        <span className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {t("generating")}
                        </span>
                      ) : job.status === "done" && job.resultUrl ? (
                        <a
                          href={job.resultUrl}
                          download
                          className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-muted"
                        >
                          <Download className="h-3.5 w-3.5" />
                          {t("download")}
                        </a>
                      ) : (
                        <span className="text-xs text-destructive" title={job.error ?? undefined}>
                          {t("failed")}
                        </span>
                      )}
                    </div>
                  </div>
                  {job.status === "done" && job.resultUrl ? (
                    job.kind === "video" ? (
                      <video
                        src={job.resultUrl}
                        controls
                        playsInline
                        className="w-full bg-black"
                        preload="metadata"
                      >
                        <track kind="captions" />
                      </video>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={job.resultUrl} alt={job.prompt} className="w-full" loading="lazy" />
                    )
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
