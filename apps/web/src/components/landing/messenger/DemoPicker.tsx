"use client"

import { cn } from "@/lib/utils"
import { FileText } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useState } from "react"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

type Question = { id: string; text: string }
type Answer = { text: string; sources: string[] }

/**
 * Живое демо: настоящий агент тестового магазина Barakat.
 *
 * Только выбор из заготовленных вопросов — ровно столько умеет /demo/ask
 * (белый список и лимиты). Поле «спросите что угодно» стало бы отдельной
 * функцией со своими токенами и злоупотреблениями, а обещать её без неё — врать.
 *
 * `enabled` — серверный признак «демо-база засеяна». Без него вопросы не
 * показываем: иначе клик приводил бы к 503 и пустоте под вопросом.
 */
export default function DemoPicker() {
  const t = useTranslations("home.demo")
  const locale = useLocale()
  const [questions, setQuestions] = useState<Question[]>([])
  const [loaded, setLoaded] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [state, setState] = useState<"idle" | "loading" | "error">("idle")

  useEffect(() => {
    let alive = true
    fetch(`${API}/demo/questions?locale=${encodeURIComponent(locale)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { enabled?: boolean; questions?: Question[] } | null) => {
        if (alive && d?.enabled && d.questions?.length) setQuestions(d.questions.slice(0, 4))
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true))
    return () => {
      alive = false
    }
  }, [locale])

  async function ask(q: Question) {
    setPicked(q.id)
    setAnswer(null)
    setState("loading")
    try {
      const r = await fetch(`${API}/demo/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: q.id }),
      })
      const d = (await r.json()) as Partial<Answer>
      if (!r.ok || !d.text) throw new Error("demo")
      setAnswer({ text: d.text, sources: d.sources ?? [] })
      setState("idle")
    } catch {
      setState("error")
    }
  }

  // Пока вопросы едут — заглушки того же размера, чтобы секция не прыгала.
  if (!loaded) {
    return (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[52px] animate-pulse rounded-2xl bg-secondary" />
        ))}
      </div>
    )
  }

  // Демо-база не засеяна или API молчит: показываем настоящий ответ из базы
  // Barakat как пример, а не пустую половину экрана.
  if (questions.length === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-[20px] border border-border bg-card p-5 lg:p-6">
        <p className="self-end rounded-[18px_18px_6px_18px] bg-online-soft px-4 py-3 text-[15px] leading-snug">
          {t("fallbackQ")}
        </p>
        <p className="max-w-[88%] rounded-[18px_18px_18px_6px] border border-border bg-background px-4 py-3 text-[15px] leading-relaxed">
          {t("fallbackA")}
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {questions.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => ask(q)}
            disabled={state === "loading"}
            aria-pressed={picked === q.id}
            className={cn(
              "min-h-[52px] rounded-2xl px-4 py-3 text-left text-[15px] leading-snug transition-colors disabled:opacity-60",
              picked === q.id
                ? "border-[1.5px] border-foreground bg-secondary font-semibold"
                : "border border-input bg-card hover:border-foreground/40",
            )}
          >
            {q.text}
          </button>
        ))}
      </div>
      <div className="rounded-[20px] border border-border bg-card p-5 lg:p-6" aria-live="polite">
        <div className="mb-3 flex items-center gap-2.5">
          <span className="size-2 rounded-full bg-online" />
          <span className="text-sm font-bold">{t("answer")}</span>
        </div>
        {state === "loading" && <p className="text-[17px] text-muted-foreground">{t("typing")}</p>}
        {state === "error" && <p className="text-[17px] text-muted-foreground">{t("error")}</p>}
        {state === "idle" && !answer && (
          <p className="text-[17px] text-muted-foreground">{t("pick")}</p>
        )}
        {state === "idle" && answer && (
          <>
            <p className="text-[17px] leading-relaxed text-pretty">{answer.text}</p>
            {answer.sources.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="sr-only">{t("sources")}</span>
                {answer.sources.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground"
                  >
                    <FileText className="size-3.5" />
                    {s}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
