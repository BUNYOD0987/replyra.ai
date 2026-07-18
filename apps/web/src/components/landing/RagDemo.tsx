"use client"

import { api } from "@/lib/api"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

/**
 * Live RAG demo in the hero: tap a question, the agent answers from the seeded
 * demo documents through the real /demo/ask path and shows its source.
 *
 * Replaces the old decorative aria-hidden transcript — the moat (answers
 * grounded in YOUR documents) is now something a visitor can poke, not a
 * screenshot. Zowy's scripted bot has nothing to demo here.
 *
 * Design constraints inherited from Hero.tsx: no framer-motion, the resting
 * state is the server state (chips + invitation bubble render in SSR HTML and
 * are visible on the first frame), animation is opt-in per interaction and
 * respects prefers-reduced-motion (answers appear instantly, no typewriter).
 *
 * Questions are deliberately mixed UZ/RU — the language mix IS the demo — so
 * chip labels are the question texts themselves, not localized copies. If the
 * API is unreachable (local dev, demo not seeded yet) we fall back to a canned
 * answer honestly labeled as an example.
 */

const QUESTIONS = [
  { id: "price", label: "Eng arzon ko‘ylak qancha?" },
  { id: "delivery", label: "Сколько стоит доставка?" },
  { id: "hours", label: "Ish vaqtingiz qanday?" },
  { id: "returns", label: "Можно вернуть товар?" },
] as const

type QuestionId = (typeof QUESTIONS)[number]["id"]

/** Canned answers mirror scripts/seed-demo.ts content — used only when the
 * live endpoint is unavailable, and always labeled as an example. */
const FALLBACK: Record<QuestionId, { text: string; source: string }> = {
  price: {
    text: "Eng arzon yozgi ko‘ylak — 149 000 so‘m. Paxta ko‘ylaklar 180 000 so‘mdan boshlanadi.",
    source: "Narxlar — Barakat.pdf",
  },
  delivery: {
    text: "Доставка по Ташкенту — 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — бесплатно.",
    source: "Narxlar — Barakat.pdf",
  },
  hours: {
    text: "Dushanba–shanba 9:00 dan 18:00 gacha ishlaymiz. Yakshanba — dam olish kuni.",
    source: "FAQ — Barakat.md",
  },
  returns: {
    text: "Да — в течение 10 дней с чеком, если вещь не носили и ярлыки на месте.",
    source: "FAQ — Barakat.md",
  },
}

type Phase =
  | { kind: "idle" }
  | { kind: "typing"; q: QuestionId }
  | { kind: "answer"; q: QuestionId; text: string; shown: string; source: string; example: boolean }

export default function RagDemo() {
  const t = useTranslations("landing.ragDemo")
  const [phase, setPhase] = useState<Phase>({ kind: "idle" })
  const [busyNote, setBusyNote] = useState("")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  function typewrite(next: Extract<Phase, { kind: "answer" }>) {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced) {
      setPhase({ ...next, shown: next.text })
      return
    }
    let i = 0
    const tick = () => {
      i += 2
      setPhase({ ...next, shown: next.text.slice(0, i) })
      if (i < next.text.length) timer.current = setTimeout(tick, 18)
    }
    tick()
  }

  async function ask(q: QuestionId) {
    if (phase.kind === "typing") return
    if (timer.current) clearTimeout(timer.current)
    setBusyNote("")
    setPhase({ kind: "typing", q })
    try {
      const res = await api.demo.ask.post({ q })
      if (res.data && "text" in res.data && typeof res.data.text === "string") {
        const sources = "sources" in res.data ? res.data.sources : undefined
        typewrite({
          kind: "answer",
          q,
          text: res.data.text,
          shown: "",
          source: (Array.isArray(sources) ? sources[0] : undefined) ?? FALLBACK[q].source,
          example: false,
        })
        return
      }
      if (res.status === 429) {
        setBusyNote(t("busy"))
        setPhase({ kind: "idle" })
        return
      }
      // demo_disabled / demo_empty / anything else → honest canned example
      typewrite({ kind: "answer", q, ...FALLBACK[q], shown: "", example: true })
    } catch {
      typewrite({ kind: "answer", q, ...FALLBACK[q], shown: "", example: true })
    }
  }

  const question = phase.kind === "idle" ? null : QUESTIONS.find((x) => x.id === phase.q)

  return (
    <div className="flex w-full flex-col items-start gap-3.5 lg:max-w-[360px]">
      <div className="w-full rounded-3xl border border-white/14 bg-white/8 p-1.5 backdrop-blur-sm">
        <div className="rounded-[18px] border border-white/14 bg-[var(--lp-glass)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_30px_80px_-20px_rgba(0,0,0,0.45)] backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-[0.9rem] font-bold">
              <span className="h-2 w-2 rounded-full bg-[#7ED09B]" aria-hidden />
              {t("agentName")}
            </div>
            <span className="rounded-full border border-white/20 px-2.5 py-0.5 text-[0.66rem] font-bold uppercase tracking-wider text-white/70">
              {t("liveBadge")}
            </span>
          </div>

          <div aria-live="polite" className="min-h-[7.5em]">
            {phase.kind === "idle" && (
              <p className="text-[0.95rem] leading-normal text-white/85">{t("invite")}</p>
            )}
            {question && (
              <p className="mb-2.5 ml-auto w-fit max-w-[92%] rounded-[14px] rounded-br-[5px] bg-white/90 px-3.5 py-2 text-[0.9rem] leading-normal text-[#181512]">
                {question.label}
              </p>
            )}
            {phase.kind === "typing" && (
              <span className="inline-flex gap-1 px-1 py-2" aria-label={t("typing")}>
                <i className="lp-dot h-1.5 w-1.5 rounded-full bg-white/80" />
                <i className="lp-dot h-1.5 w-1.5 rounded-full bg-white/80 [animation-delay:.15s]" />
                <i className="lp-dot h-1.5 w-1.5 rounded-full bg-white/80 [animation-delay:.3s]" />
              </span>
            )}
            {phase.kind === "answer" && (
              <>
                <p className="text-[0.95rem] leading-normal">{phase.shown}</p>
                {phase.shown.length >= phase.text.length && (
                  <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[0.72rem] text-white/65">
                    <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 font-semibold">
                      {t("sourceLabel")} {phase.source}
                    </span>
                    {phase.example && <span>{t("exampleNote")}</span>}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex w-full flex-wrap gap-2">
        {QUESTIONS.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => ask(q.id)}
            disabled={phase.kind === "typing"}
            className="rounded-full border border-white/25 bg-white/8 px-3.5 py-2 text-[0.84rem] font-medium text-white backdrop-blur-sm transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-white/50 hover:bg-white/15 disabled:opacity-50 disabled:hover:translate-y-0"
          >
            {q.label}
          </button>
        ))}
      </div>

      <p className="text-[0.78rem] text-white/60">{busyNote || t("hint")}</p>
    </div>
  )
}
