"use client"

import { cn } from "@/lib/utils"
import { useEffect, useRef } from "react"

/**
 * Обёртка живого чата. Анимация — CSS по готовым задержкам (landing-motion),
 * здесь только перезапуск: сервер отдаёт data-play, и первый показ идёт без
 * JS; чат ушёл из вида — атрибут снимаем, вернулся — ставим, и разговор
 * проигрывается с начала.
 */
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
    const io = new IntersectionObserver(([e]) => {
      if (!e) return
      if (!e.isIntersecting) el.removeAttribute("data-play")
      else if (!el.hasAttribute("data-play")) el.setAttribute("data-play", "")
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div ref={ref} data-play="" className={cn("live-chat", className)}>
      {children}
    </div>
  )
}
