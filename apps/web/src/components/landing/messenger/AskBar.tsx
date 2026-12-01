"use client"

import { motionVars, streamWords } from "@/lib/landing-motion"
import { cn } from "@/lib/utils"
import { ArrowUp } from "lucide-react"
import { useEffect, useState } from "react"

type Question = { id: string; text: string }

/**
 * Живая строка вопроса внизу экрана — приём с tryarchitect.com: пилюля,
 * в которой сама печатается очередная реплика покупателя, и кнопка
 * «отправить». Клик ведёт к демо и задаёт этот вопрос настоящему агенту.
 *
 * Рендерится внутри DemoPicker — вопросы и `ask` общие, без событий и
 * порталов. Скрывается, пока демо и так на экране (иначе дубль вопросов), на
 * первом экране, у финала и подвала. Только с md: на телефоне внизу липкая
 * «Начать бесплатно». В низком горизонтальном окне (телефон набок, 844×390)
 * тоже нет — там строка с шапкой закрывали бы 38% экрана, как и липкая
 * кнопка (StickyCta), которую в таком окне тоже прячем.
 * Скрытая строка — inert: невидимые кнопки не ловят фокус с клавиатуры.
 * Вопросы сменяются раз в 5 с и только без «уменьшить движение».
 */
export default function AskBar({
  questions,
  onAsk,
  hidden,
  label,
}: {
  questions: Question[]
  onAsk: (q: Question) => void
  hidden: boolean
  label: string
}) {
  const [index, setIndex] = useState(0)
  const [inHideZone, setInHideZone] = useState(false)
  const [overlapsContent, setOverlapsContent] = useState(false)
  const off = hidden || inHideZone || overlapsContent

  useEffect(() => {
    if (off || questions.length < 2) return
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return
    const id = setInterval(() => setIndex((i) => (i + 1) % questions.length), 5000)
    return () => clearInterval(id)
  }, [off, questions.length])

  // Существующие крупные исключённые зоны (первый экран, тарифы и финал)
  // прячут AskBar целиком: там есть более важные CTA.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return
    const zones = document.querySelectorAll("[data-askbar-hide], footer")
    if (zones.length === 0) return
    const seen = new Set<Element>()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) seen.add(e.target)
        else seen.delete(e.target)
      }
      setInHideZone(seen.size > 0)
    })
    for (const z of zones) io.observe(z)
    return () => io.disconnect()
  }, [])

  // Скрываем AskBar только при реальном пересечении контента с самой
  // панелью. Горизонтальные и вертикальные root margins задают точную
  // область панели; наблюдатель не реагирует на элементы по бокам и не
  // требует измерять всю страницу на каждом scroll-event.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return
    const panel = document.querySelector<HTMLElement>("[data-askbar-panel]")
    const content = document.querySelectorAll<HTMLElement>(
      'main section :is(h1, h2, h3, p, a, button, figure, article, li, [class*="rounded-"])',
    )
    if (!panel || content.length === 0) return

    let io: IntersectionObserver | undefined
    const seen = new Set<Element>()
    const observe = () => {
      io?.disconnect()
      seen.clear()
      const rect = panel.getBoundingClientRect()
      if (!rect.width || !rect.height) {
        setOverlapsContent(false)
        return
      }

      io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) seen.add(entry.target)
            else seen.delete(entry.target)
          }
          setOverlapsContent(seen.size > 0)
        },
        {
          rootMargin: `${-rect.top}px ${-(window.innerWidth - rect.right)}px ${-(window.innerHeight - rect.bottom)}px ${-rect.left}px`,
        },
      )
      for (const element of content) {
        // The bar lives inside the demo section. Ignore its own subtree
        // and wrappers; only unrelated page content can be covered by it.
        if (!element.contains(panel) && !panel.contains(element)) io.observe(element)
      }
    }

    observe()
    window.addEventListener("resize", observe, { passive: true })
    return () => {
      io?.disconnect()
      window.removeEventListener("resize", observe)
    }
  }, [])

  const q = questions[index] ?? questions[0]
  if (!q) return null
  const words = streamWords(q.text, 120)

  const go = () => {
    onAsk(q)
    document.getElementById("demo")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <div
      data-askbar-panel
      data-hidden={off ? "" : undefined}
      inert={off}
      className={cn(
        "fixed bottom-6 left-1/2 z-40 hidden w-[min(560px,calc(100vw-2.5rem))] -translate-x-1/2 md:block [@media(max-height:500px)_and_(orientation:landscape)]:hidden",
        "transition-[opacity,translate] duration-300 ease-out data-[hidden]:pointer-events-none data-[hidden]:translate-y-3 data-[hidden]:opacity-0",
      )}
    >
      <div className="flex h-14 items-center gap-3 rounded-full border border-border bg-card/90 pr-2 pl-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.6)] backdrop-blur-md">
        <span
          aria-hidden
          className="size-2 shrink-0 rounded-full bg-online ring-4 ring-online-soft"
        />
        {/* key — новый вопрос печатается с начала (перезапуск CSS-анимации);
            data-play — только у видимой строки, скрытая не мигает кареткой. */}
        <button
          type="button"
          onClick={go}
          aria-label={label}
          className="min-w-0 flex-1 cursor-text truncate text-left text-[15px]"
        >
          <span key={q.id} data-play={off ? undefined : ""} className="live-chat" aria-hidden>
            {words.map((w) => (
              <span key={w.at} className="lc-word" style={motionVars({ at: w.at })}>
                {w.text}
              </span>
            ))}
            <span className="lc-caret" />
          </span>
        </button>
        <button
          type="button"
          onClick={go}
          aria-label={label}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-[background-color,scale] hover:bg-primary/85 active:scale-[0.96]"
        >
          <ArrowUp className="size-[18px]" strokeWidth={2.4} />
        </button>
      </div>
    </div>
  )
}
