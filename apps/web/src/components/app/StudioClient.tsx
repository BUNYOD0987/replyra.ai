"use client"

import { api } from "@/lib/api"
import { Clapperboard, Download, Film, Loader2, Plus, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useRef, useState } from "react"

type VideoJob = {
  id: string
  status: string
  model: string
  prompt: string
  imageUrl: string
  videoUrl: string | null
  error: string | null
  durationSec: number
  expiresAt: Date | null
  createdAt: Date
}

type StudioStatus = {
  ready: boolean
  models: Record<string, string>
  durations: readonly string[]
}

const RUNNING = new Set(["queued", "running"])

/**
 * AI Studio: фото товара → видео через ИИ. Загрузка — data URL в API (байты
 * лежат в БД, наружу отдаётся публичным негадаемым адресом — он же идёт
 * провайдеру генерации), затем задача в очередь; список сам обновляется,
 * пока в нём есть активные генерации.
 */
export default function StudioClient({
  initialJobs,
  status,
}: {
  initialJobs: VideoJob[]
  status: StudioStatus
}) {
  const t = useTranslations("studioB")
  const [jobs, setJobs] = useState<VideoJob[]>(initialJobs)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [prompt, setPrompt] = useState("")
  const [model, setModel] = useState(Object.keys(status.models)[0] ?? "")
  const [duration, setDuration] = useState(status.durations[0] ?? "5")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // Пока есть активные генерации — опрашиваем список.
  useEffect(() => {
    if (!jobs.some((j) => RUNNING.has(j.status))) return
    const timer = setInterval(async () => {
      const { data, error } = await api.video.jobs.get()
      if (!error && data) setJobs(data as unknown as VideoJob[])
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
        const { data, error: apiError } = await api.video.images.post({ dataUrl })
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

  async function submit() {
    if (!imageUrl) {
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
      const { data, error: apiError } = await api.video.jobs.post({
        imageUrl,
        prompt: prompt.trim(),
        model,
        duration,
      })
      if (apiError || !data || "error" in data) {
        const message = data && "error" in data ? String(data.error) : t("submitFailed")
        throw new Error(message)
      }
      setJobs((prev) => [data as unknown as VideoJob, ...prev])
      setPrompt("")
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
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      {/* Форма */}
      <div className="rounded-xl border border-border bg-card p-5">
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

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t("promptPlaceholder")}
          rows={3}
          className="mt-4 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
          maxLength={2000}
        />

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("model")}
            </span>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-2 py-2 text-sm"
            >
              {Object.entries(status.models).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("duration")}
            </span>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-2 py-2 text-sm"
            >
              {status.durations.map((d) => (
                <option key={d} value={d}>
                  {t("seconds", { n: d })}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || uploading || !imageUrl}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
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
          jobs.map((job) => (
            <div key={job.id} className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="flex items-start gap-4 p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={job.imageUrl}
                  alt=""
                  className="h-16 w-16 flex-none rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm">{job.prompt}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(job.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex-none">
                  {RUNNING.has(job.status) ? (
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {t("generating")}
                    </span>
                  ) : job.status === "done" && job.videoUrl ? (
                    <a
                      href={job.videoUrl}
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
              {job.status === "done" && job.videoUrl ? (
                <video
                  src={job.videoUrl}
                  controls
                  playsInline
                  className="w-full bg-black"
                  preload="metadata"
                >
                  <track kind="captions" />
                </video>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
