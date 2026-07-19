"use client"

import { useEffect, useRef } from "react"

type Props = {
  children: React.ReactNode
  delay?: number
  className?: string
}

/**
 * Scroll-reveal for below-the-fold sections.
 *
 * Was framer-motion, which serialises `initial` into the SSR HTML. Because
 * useReducedMotion() cannot run on the server, React hydrated the reduced-motion
 * branch (a plain div, no style prop) over markup that already carried
 * opacity:0 — and React does not patch inline-style mismatches on hydration.
 * Verified against a production build: 19 blocks stayed at computed opacity 0
 * forever. The motion accommodation was erasing the page for exactly the users
 * it was meant to help.
 *
 * The hidden state now lives in CSS behind prefers-reduced-motion:
 * no-preference, so the reveal is opt-in by media query instead of by a runtime
 * branch that has no server equivalent. JS only adds the "in" class.
 */
export default function FadeIn({ children, delay = 0, className }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        el.classList.add("lp-fade-in")
        io.disconnect() // once: true
      },
      // Низкий порог: у блока выше ~8 вьюпортов 25% не покажутся НИКОГДА —
      // секция осталась бы невидимой. 3% пересечения достаточно для реплея.
      { threshold: 0.03 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={className ? `lp-fade ${className}` : "lp-fade"}
      style={delay ? { transitionDelay: `${delay}s` } : undefined}
    >
      {children}
    </div>
  )
}
