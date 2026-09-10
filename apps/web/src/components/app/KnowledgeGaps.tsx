"use client"

import {
  type AnswerDetail,
  KNOWLEDGE_ANSWER,
  KNOWLEDGE_GAP_RESOLVED,
} from "@/components/app/KnowledgeManager"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { Check } from "lucide-react"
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
 *
 * «Добавить ответ» открывает вкладку «Текст» с вопросом в названии; после
 * сохранения вопрос закрывается сам (KNOWLEDGE_GAP_RESOLVED). «Добавил» —
 * для тех, кто дописал ответ в документ и загрузил его заново.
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
    function onResolved(e: Event) {
      const id = (e as CustomEvent<string>).detail
      setGaps((prev) => prev?.filter((g) => g.id !== id) ?? null)
    }
    window.addEventListener(KNOWLEDGE_GAP_RESOLVED, onResolved)
    return () => window.removeEventListener(KNOWLEDGE_GAP_RESOLVED, onResolved)
  }, [])

  async function resolve(id: string) {
    setGaps((prev) => prev?.filter((g) => g.id !== id) ?? null)
    await api.knowledge
      .gaps({ id })
      .resolve.post()
      .catch(() => {})
  }

  function answer(g: Gap) {
    window.dispatchEvent(
      new CustomEvent<AnswerDetail>(KNOWLEDGE_ANSWER, { detail: { gapId: g.id, query: g.query } }),
    )
  }

  if (error) return <p className="text-sm text-destructive">{t("gapsError")}</p>
  if (gaps === null) return null

  return (
    // id — цель ссылки «Добавить ответы» с панели.
    <section
      id="gaps"
      className="scroll-mt-24 rounded-[20px] border bg-card px-5 pt-5 pb-2 sm:px-6"
    >
      <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("gapsTitle")}</h2>
      <p className="mt-1 pb-3 text-sm leading-normal text-foreground/75">{t("gapsDesc")}</p>

      {gaps.length === 0 ? (
        <p className="border-t py-5 text-sm text-muted-foreground">
          {/* «Бот находил ответ на всё» — утверждение о прошлом. Пока диалогов
              не было, утверждать нечего: говорим, что список ждёт первых
              вопросов. */}
          {t(hasConversations ? "gapsEmpty" : "gapsNoConversations")}
        </p>
      ) : (
        <ul>
          {gaps.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t py-3.5">
              <span className="min-w-0 flex-1 basis-60 text-[15px] font-bold text-foreground">
                «{g.query}»
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {t("gapsCount", { count: g.askedCount })}
              </span>
              <span className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => answer(g)}>
                  {t("gapsAnswer")}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => resolve(g.id)}>
                  <Check className="size-4" />
                  {t("gapsResolve")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
