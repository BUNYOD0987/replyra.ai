"use client"

import { AlertTriangle, Check, Loader2, RefreshCw, RotateCw } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

type QueueRow = {
  name: string
  active: number
  waiting: number
  failed: number
  delayed: number
  completed: number
  ok: boolean
}
type Job = {
  id: string
  name: string
  attempts: number
  at: number | null
  finishedAt: number | null
  failedReason: string | null
  preview: string
}
type State = "failed" | "waiting" | "active" | "delayed" | "completed"
const STATES: State[] = ["failed", "waiting", "active", "delayed", "completed"]

/**
 * Своя страница очередей вместо Bull Board.
 *
 * Bull Board — отдельное приложение с собственным оформлением: оно решает
 * задачу, но выглядит как чужой продукт внутри своего. Здесь тот же набор
 * действий (посмотреть задачи по состоянию, увидеть причину падения,
 * перезапустить) в интерфейсе кабинета.
 *
 * Порядок состояний не алфавитный, а по важности: сюда заходят, когда
 * «клиент написал, а ответа нет», и первым делом нужны упавшие.
 */
export default function QueuesExplorer() {
  const t = useTranslations("adminB")
  const [queues, setQueues] = useState<QueueRow[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [state, setState] = useState<State>("failed")
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState<string | null>(null)

  const loadQueues = useCallback(async () => {
    try {
      const res = await fetch(`${API}/admin/queues-health`, { credentials: "include" })
      if (!res.ok) return
      const d = (await res.json()) as { queues: QueueRow[] }
      setQueues(d.queues)
      // Открываем первую очередь, где что-то упало: именно её и пришли смотреть.
      setSelected(
        (cur) => cur ?? d.queues.find((q) => q.failed > 0)?.name ?? d.queues[0]?.name ?? null,
      )
    } catch {
      setQueues([])
    }
  }, [])

  const loadJobs = useCallback(async () => {
    if (!selected) return
    setBusy(true)
    try {
      const res = await fetch(`${API}/admin/queues/${selected}/jobs?state=${state}&limit=25`, {
        credentials: "include",
      })
      const d = (await res.json()) as { jobs?: Job[] }
      setJobs(d.jobs ?? [])
    } catch {
      setJobs([])
    } finally {
      setBusy(false)
    }
  }, [selected, state])

  useEffect(() => {
    loadQueues()
  }, [loadQueues])
  useEffect(() => {
    loadJobs()
  }, [loadJobs])

  async function retry(id: string) {
    if (!selected) return
    setRetrying(id)
    try {
      await fetch(`${API}/admin/queues/${selected}/jobs/${id}/retry`, {
        method: "POST",
        credentials: "include",
      })
      await Promise.all([loadJobs(), loadQueues()])
    } finally {
      setRetrying(null)
    }
  }

  const fmt = (ms: number | null) =>
    ms
      ? new Date(ms).toLocaleString("ru-RU", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—"

  return (
    <section className="rounded-[20px] border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
        <div>
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {t("queuesTitle")}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("queuesDesc")}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            loadQueues()
            loadJobs()
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors hover:bg-accent"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t("healthRefresh")}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr]">
        {/* Очереди */}
        <ul className="border-b p-3 lg:border-r lg:border-b-0">
          {(queues ?? []).map((q) => {
            const on = q.name === selected
            return (
              <li key={q.name}>
                <button
                  type="button"
                  onClick={() => setSelected(q.name)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
                    on ? "bg-accent" : "hover:bg-accent/50"
                  }`}
                >
                  <span className="truncate font-mono text-xs text-foreground">{q.name}</span>
                  {q.failed > 0 ? (
                    <span className="shrink-0 rounded-md bg-destructive/15 px-1.5 py-0.5 text-xs font-medium text-destructive tabular-nums">
                      {q.failed}
                    </span>
                  ) : q.waiting > 0 ? (
                    <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-500 tabular-nums">
                      {q.waiting}
                    </span>
                  ) : null}
                </button>
              </li>
            )
          })}
          {queues === null && (
            <li className="px-3 py-2 text-xs text-muted-foreground">{t("healthLoading")}</li>
          )}
        </ul>

        {/* Задачи */}
        <div className="min-w-0 p-4">
          <div className="flex flex-wrap gap-1.5">
            {STATES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setState(s)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  state === s
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                {t(`queueState_${s}`)}
              </button>
            ))}
          </div>

          <div className="mt-4">
            {busy && jobs === null ? (
              <p className="py-10 text-center text-xs text-muted-foreground">
                {t("healthLoading")}
              </p>
            ) : (jobs?.length ?? 0) === 0 ? (
              <p className="flex items-center justify-center gap-2 py-10 text-center text-xs text-muted-foreground">
                {state === "failed" && (
                  <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                )}
                {state === "failed" ? t("queueNoFailed") : t("queueEmpty")}
              </p>
            ) : (
              <ul className="space-y-2">
                {jobs?.map((j) => (
                  <li key={j.id} className="rounded-xl border bg-background/40 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-foreground">
                        #{j.id} · {j.name}
                      </span>
                      <span className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                        <span>{fmt(j.at)}</span>
                        {j.attempts > 0 && <span>{t("queueAttempts", { n: j.attempts })}</span>}
                        {state === "failed" && (
                          <button
                            type="button"
                            onClick={() => retry(j.id)}
                            disabled={retrying === j.id}
                            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                          >
                            {retrying === j.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <RotateCw className="h-3 w-3" aria-hidden="true" />
                            )}
                            {t("queueRetry")}
                          </button>
                        )}
                      </span>
                    </div>

                    {j.failedReason && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-destructive/5 px-2.5 py-2 text-xs text-destructive">
                        <AlertTriangle className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="break-all">{j.failedReason}</span>
                      </p>
                    )}
                    <p className="mt-1.5 truncate font-mono text-xs text-muted-foreground">
                      {j.preview}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
