"use client"

import { api } from "@/lib/api"
import { ChevronDown, ChevronRight, ListChecks, Loader2 } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"

type Run = {
  id: string
  status: string
  channel: string
  error: string | null
  startedAt: string
  finishedAt: string | null
}

type Step = {
  seq: number
  nodeType: string
  status: string
  detail: string | null
}

const STATUS_DOT: Record<string, string> = {
  completed: "bg-success",
  failed: "bg-destructive",
  running: "bg-amber-500",
  waiting: "bg-amber-500",
}

/**
 * Execution log under the flow editor. The runtime has been writing
 * workflow_runs since it shipped, but the UI never read them back — an
 * enabled workflow ran blind on live customer messages. This is the read side.
 */
export default function WorkflowRuns({ agentId }: { agentId: string }) {
  const t = useTranslations("workflowB.runs")
  const locale = useLocale()
  const [runs, setRuns] = useState<Run[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [steps, setSteps] = useState<Record<string, Step[]>>({})

  const load = useCallback(async () => {
    const { data } = await api.workflows.runs.get({ query: { agentId } })
    setRuns((data as { runs: Run[] } | null)?.runs ?? [])
  }, [agentId])

  useEffect(() => {
    load().catch(() => setRuns([]))
  }, [load])

  async function toggle(id: string) {
    if (openId === id) {
      setOpenId(null)
      return
    }
    setOpenId(id)
    if (!steps[id]) {
      const { data } = await api.workflows.runs({ id }).get()
      const detail = data as { steps: Step[] } | null
      if (detail?.steps) setSteps((s) => ({ ...s, [id]: detail.steps }))
    }
  }

  function duration(run: Run): string | null {
    if (!run.finishedAt) return null
    const ms = new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()
    return `${Math.max(ms / 1000, 0.1).toFixed(1)}s`
  }

  return (
    <div className="mt-6 rounded-[20px] border bg-card p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <ListChecks className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("title")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
        </div>
      </div>

      {runs === null ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> …
        </div>
      ) : runs.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {runs.map((run) => (
            <li key={run.id}>
              <button
                type="button"
                onClick={() => toggle(run.id)}
                className="flex w-full items-center gap-3 rounded-lg border border-border bg-accent/40 px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
              >
                {openId === run.id ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[run.status] ?? "bg-muted-foreground"}`}
                />
                <span className="font-medium text-foreground">{t(`status.${run.status}`)}</span>
                <span className="text-muted-foreground">{run.channel}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {duration(run) ?? ""} · {new Date(run.startedAt).toLocaleString(locale)}
                </span>
              </button>
              {run.error && openId === run.id && (
                <p className="mt-1 px-9 text-xs text-destructive">{run.error}</p>
              )}
              {openId === run.id && steps[run.id] && (
                <ol className="mt-1 flex flex-col gap-1 px-9 pb-2">
                  {steps[run.id].map((step) => (
                    <li
                      key={step.seq}
                      className="flex items-center gap-2 text-xs text-muted-foreground"
                    >
                      <span className="w-5 text-right tabular-nums">{step.seq}.</span>
                      <span className="font-medium text-foreground">{step.nodeType}</span>
                      <span
                        className={step.status === "error" ? "text-destructive" : "text-success"}
                      >
                        {step.status}
                      </span>
                      {step.detail && <span className="truncate">{step.detail}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
