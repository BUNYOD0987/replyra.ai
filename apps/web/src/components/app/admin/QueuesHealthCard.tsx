"use client"

import { AlertTriangle, ArrowUpRight, Check, Loader2, RefreshCw } from "lucide-react"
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

/**
 * Состояние доставки сообщений — в интерфейсе продукта, а не на чужой панели.
 *
 * Раньше здесь была одна кнопка «Открыть очереди», уводившая в Bull Board: он
 * решает другую задачу (посмотреть payload, перезапустить задачу) и выглядит
 * как отдельный продукт. А вопрос, ради которого сюда заходят — «доходят ли
 * сейчас сообщения клиентов» — должен отвечаться здесь и с одного взгляда.
 *
 * Читается так: красное — сообщения терялись, жёлтое — очередь копится
 * (обычно лежит воркер), зелёное — доставка идёт.
 */
export default function QueuesHealthCard() {
  const t = useTranslations("adminB")
  const [rows, setRows] = useState<QueueRow[] | null>(null)
  const [failedLoad, setFailedLoad] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const res = await fetch(`${API}/admin/queues-health`, { credentials: "include" })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { queues: QueueRow[] }
      setRows(data.queues)
      setFailedLoad(false)
    } catch {
      setFailedLoad(true)
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const totalFailed = rows?.reduce((n, r) => n + r.failed, 0) ?? 0
  const totalWaiting = rows?.reduce((n, r) => n + r.waiting, 0) ?? 0
  const unreachable = rows?.some((r) => !r.ok) ?? false

  // Одна строка вместо девяти чисел: заходящий сюда хочет ответ, а не отчёт.
  const verdict = unreachable
    ? { tone: "bad", text: t("healthRedisDown") }
    : totalFailed > 0
      ? { tone: "bad", text: t("healthFailed", { n: totalFailed }) }
      : totalWaiting > 0
        ? { tone: "warn", text: t("healthWaiting", { n: totalWaiting }) }
        : { tone: "good", text: t("healthOk") }

  const toneClass =
    verdict.tone === "bad"
      ? "text-destructive"
      : verdict.tone === "warn"
        ? "text-amber-500"
        : "text-emerald-500"

  return (
    <section className="rounded-[20px] border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {t("health")}
          </h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs">
            {rows === null && !failedLoad ? (
              <span className="text-muted-foreground">{t("healthLoading")}</span>
            ) : failedLoad ? (
              <span className="text-destructive">{t("healthLoadError")}</span>
            ) : (
              <>
                {verdict.tone === "good" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                ) : (
                  <AlertTriangle className={`h-3.5 w-3.5 ${toneClass}`} aria-hidden="true" />
                )}
                <span className={toneClass}>{verdict.text}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t("healthRefresh")}
          </button>
          {/* Bull Board остаётся — но как углублённый режим, а не единственный. */}
          <a
            href={`${API}/admin/queues`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {t("healthAdvanced")}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {rows && rows.length > 0 && (
        <ul className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((q) => {
            const bad = !q.ok || q.failed > 0
            const warn = !bad && q.waiting > 0
            return (
              <li
                key={q.name}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                  bad
                    ? "border-destructive/40 bg-destructive/5"
                    : warn
                      ? "border-amber-500/40 bg-amber-500/5"
                      : "bg-background/40"
                }`}
              >
                <span className="truncate font-mono text-xs text-foreground">{q.name}</span>
                <span className="flex shrink-0 items-center gap-2.5 text-xs tabular-nums">
                  {!q.ok ? (
                    <span className="text-destructive">{t("healthUnknown")}</span>
                  ) : (
                    <>
                      {q.failed > 0 && (
                        <span className="text-destructive" title={t("healthColFailed")}>
                          ✕&nbsp;{q.failed}
                        </span>
                      )}
                      {q.waiting > 0 && (
                        <span className="text-amber-500" title={t("healthColWaiting")}>
                          •&nbsp;{q.waiting}
                        </span>
                      )}
                      {q.active > 0 && (
                        <span className="text-sky-500" title={t("healthColActive")}>
                          ▸&nbsp;{q.active}
                        </span>
                      )}
                      <span className="text-muted-foreground" title={t("healthColCompleted")}>
                        {q.completed}
                      </span>
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
