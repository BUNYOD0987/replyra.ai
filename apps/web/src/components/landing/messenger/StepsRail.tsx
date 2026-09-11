"use client"

import { useEffect, useRef } from "react"

/**
 * Какой шаг сейчас на экране: наблюдает за мини-экранами `[data-step]` и
 * ставит `data-active` на секцию — CSS приглушает остальные пункты в левой
 * колонке (globals.css). Без JS атрибута нет, и все пункты в полный цвет.
 */
export default function StepsRail({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = ref.current
    if (!root || typeof IntersectionObserver === "undefined") return
    const screens = [...root.querySelectorAll<HTMLElement>("[data-step]")]
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).at(-1)
        if (hit) root.dataset.active = (hit.target as HTMLElement).dataset.step
      },
      { rootMargin: "-40% 0px -40% 0px" },
    )
    for (const s of screens) io.observe(s)
    return () => io.disconnect()
  }, [])

  return (
    <div ref={ref} className="steps-rail contents">
      {children}
    </div>
  )
}
