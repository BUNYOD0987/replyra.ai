"use client"

import { cn } from "@/lib/utils"
import { useEffect, useRef } from "react"

/**
 * Обёртка живого чата. Анимация — CSS по готовым задержкам (landing-motion),
 * здесь только перезапуск: сервер отдаёт data-play, и первый показ идёт без
 * JS; чат целиком ушёл из вида — атрибут снимаем, вернулся — ставим, и
 * разговор проигрывается с начала.
 *
 * Снизу (виден верх карточки) — сразу: реплики идут сверху вниз, и видимая
 * часть заполняется первой. Сверху (виден только низ) — лишь когда чат в кадре
 * хотя бы на REPLAY_AT (или занимает REPLAY_AT высоты окна, если он выше
 * окна, как у телефона набок); до того атрибута нет и видна готовая переписка.
 * Раньше перезапуск шёл с первого пикселя с любой стороны: при возврате к
 * низу карточки её видимая часть пустела на 5–6 с, пока реплики доходили.
 */
const REPLAY_AT = 0.6
const STEPS = Array.from({ length: 11 }, (_, i) => i / 10)

export default function LiveChat({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e) return
        if (!e.isIntersecting) {
          el.removeAttribute("data-play")
          return
        }
        const topVisible = e.boundingClientRect.top >= (e.rootBounds?.top ?? 0)
        const fillsView =
          e.rootBounds !== null && e.intersectionRect.height >= e.rootBounds.height * REPLAY_AT
        if (
          (topVisible || e.intersectionRatio >= REPLAY_AT || fillsView) &&
          !el.hasAttribute("data-play")
        )
          el.setAttribute("data-play", "")
      },
      { threshold: STEPS },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div ref={ref} data-play="" className={cn("live-chat", className)}>
      {children}
    </div>
  )
}
