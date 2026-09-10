"use client"

import { api } from "@/lib/api"
import { Check, HelpCircle } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

// Eden Treaty revives ISO date strings into Date objects on the way through,
// so this field is a Date at runtime despite the API returning a string.
type Gap = { id: string; query: string; askedCount: number; lastAskedAt: string | Date }

/** Пустой список значит разное до и после первого диалога — отсюда флаг. */
type GapsResponse = { gaps: Gap[]; hasConversations: boolean }

/**
 * The report a scripted bot cannot produce: not "the agent replied 400 times"
 * but "eleven people asked about delivery to Samarkand and got nothing."
 * Every line is a concrete thing to add to the knowledge base.
 */
export default function KnowledgeGaps() {
  const t = useTranslations("knowledge")
  const [gaps, setGaps] = useState<Gap[] | null>(null)
  const [hasConversations, setHasConversations] = useState(false)
  const [error, setError] = useState(false)

  async function refresh() {
    const { data, error: reqError } = await api.knowledge.gaps.get()
    if (reqError || !data) {
      setError(true)
      return
    }
    const res = data as GapsResponse
    setGaps(res.gaps)
    setHasConversations(res.hasConversations)
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => setError(true))
  }, [])

  async function resolve(id: string) {
    setGaps((prev) => prev?.filter((g) => g.id !== id) ?? null)
    await api.knowledge
      .gaps({ id })
      .resolve.post()
      .catch(() => {})
  }

  if (error) return <p className="text-xs text-destructive">{t("gapsError")}</p>
  if (gaps === null) return null

  return (
    // id — цель ссылки «Добавить ответы» с панели.
    <section id="gaps" className="mb-6 scroll-mt-24 rounded-[20px] border bg-card p-6">
      <div className="flex items-center gap-3 mb-2">
        <div className="h-10 w-10 rounded-xl bg-warning/15 grid place-items-center text-warning">
          <HelpCircle className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{t("gapsTitle")}</h3>
          <p className="text-xs text-muted-foreground">{t("gapsDesc")}</p>
        </div>
      </div>

      {gaps.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {/* «Бот находил ответ на всё» — утверждение о прошлом. Пока диалогов
              не было, утверждать нечего: говорим, что список ждёт первых
              вопросов. */}
          {t(hasConversations ? "gapsEmpty" : "gapsNoConversations")}
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {gaps.map((g) => (
            <li
              key={g.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-accent/40 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-foreground">{g.query}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t("gapsCount", { count: g.askedCount })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => resolve(g.id)}
                className="shrink-0 flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground hover:bg-accent"
              >
                <Check className="h-3 w-3" /> {t("gapsResolve")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
