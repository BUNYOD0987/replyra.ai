"use client"

import { useEffect, useRef } from "react"

/**
 * Контекстный курсор (приём с витрины курсоров Rachel How): над живым чатом и
 * вопросами демо рядом со стрелкой всплывает пилюля «Спросить агента».
 * Системная стрелка остаётся на месте — пилюля только подсказывает, что здесь
 * можно кликнуть. Текст берётся из data-cursor ближайшего предка под
 * указателем.
 *
 * Только мышь и только без «уменьшить движение». Позиция — transform по кадру
 * с догонялкой, без React-состояния: перерисовка дерева на каждое движение
 * мыши клала бы телефонный процессор, а здесь её нет вовсе.
 */
export default function CursorLabel() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const media = "(pointer: fine) and (prefers-reduced-motion: no-preference)"
    if (!window.matchMedia(media).matches) return

    let x = 0
    let y = 0
    let tx = 0
    let ty = 0
    let raf = 0
    let label = ""
    const place = () => {
      el.style.transform = `translate3d(${x + 16}px, ${y + 20}px, 0)`
    }
    const tick = () => {
      x += (tx - x) * 0.22
      y += (ty - y) * 0.22
      place()
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.4 ? requestAnimationFrame(tick) : 0
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return
      tx = e.clientX
      ty = e.clientY
      const zone = (e.target as Element | null)?.closest?.<HTMLElement>("[data-cursor]")
      const next = zone?.dataset.cursor ?? ""
      if (next !== label) {
        // Появляться у стрелки, а не прилетать из прошлого места.
        if (!label) {
          x = tx
          y = ty
          place()
        }
        label = next
        if (next) el.textContent = next
        el.toggleAttribute("data-on", Boolean(next))
      }
      if (label && !raf) raf = requestAnimationFrame(tick)
    }
    const hide = () => {
      label = ""
      el.removeAttribute("data-on")
    }

    document.addEventListener("pointermove", onMove, { passive: true })
    // Колесо крутит страницу, мышь стоит, а под неё приезжает чат: браузер
    // шлёт pointerover без pointermove — подсказка должна появиться и тут.
    document.addEventListener("pointerover", onMove, { passive: true })
    document.documentElement.addEventListener("pointerleave", hide)
    window.addEventListener("blur", hide)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener("pointermove", onMove)
      document.removeEventListener("pointerover", onMove)
      document.documentElement.removeEventListener("pointerleave", hide)
      window.removeEventListener("blur", hide)
    }
  }, [])

  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-50 rounded-full bg-foreground px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap text-background opacity-0 shadow-[0_8px_24px_-8px_rgba(18,22,19,0.45)] transition-[opacity,scale] duration-200 [scale:0.85] data-[on]:opacity-100 data-[on]:[scale:1]"
    />
  )
}
