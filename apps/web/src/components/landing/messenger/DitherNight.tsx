"use client"

import { useEffect, useRef } from "react"

/**
 * Ночное небо за чатом первого экрана — dither: квадратные «пиксели», размер
 * и плотность которых задаёт поле яркости. Приём сетки Dither Charts из Amicro
 * (MIT) и полутоновых кубов Architect. Золото (--brand) — «луна» справа
 * сверху, зелёный (--online) — свечение у горизонта слева снизу; к краям
 * клетки прореживает матрица Байера 4×4, отсюда зернистый край вместо
 * размытого пятна.
 *
 * Один рисунок на размер и тему. С мышью клетки у курсора подрастают:
 * перерисовка по кадру только пока курсор над блоком. На телефоне и при
 * «уменьшить движение» — статичная картинка.
 */

// Порог клетки (i, j): (BAYER[(j % 4) * 4 + i % 4] + 0.5) / 16.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

function falloff(dx: number, dy: number, r: number) {
  const d = Math.hypot(dx, dy) / r
  return d >= 1 ? 0 : (1 - d) * (1 - d)
}

export default function DitherNight({ className }: { className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const box = boxRef.current
    const canvas = canvasRef.current
    const host = box?.parentElement
    const ctx = canvas?.getContext("2d")
    if (!box || !canvas || !host || !ctx) return

    let w = 0
    let h = 0
    let dpr = 1
    let raf = 0
    let px = -1e4
    let py = -1e4
    let gold = ""
    let green = ""

    const readColors = () => {
      const s = getComputedStyle(box)
      gold = s.getPropertyValue("--brand").trim() || "#c9962e"
      green = s.getPropertyValue("--online").trim() || "#1f9d5c"
    }

    const draw = () => {
      raf = 0
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const cell = w < 560 ? 6 : 7
      const big = Math.max(w, h)
      const moonX = w * 0.8
      const moonY = h * 0.16
      const glowX = w * 0.08
      const glowY = h * 0.96
      for (let y = 0, j = 0; y < h; y += cell, j++) {
        for (let x = 0, i = 0; x < w; x += cell, i++) {
          const cx = x + cell / 2
          const cy = y + cell / 2
          const moon = falloff(cx - moonX, cy - moonY, big * 0.46)
          const glow = falloff(cx - glowX, cy - glowY, big * 0.5) * 0.75
          const near = falloff(cx - px, cy - py, 110) * 0.45
          // У краёв холста поле гаснет: иначе рисунок обрывался прямой линией.
          const edge = Math.min(cx, w - cx, cy, h - cy) / 64
          const v = Math.min(1, Math.max(moon, glow) + near) * Math.min(1, edge)
          if (v < 0.03) continue
          // Слабое поле решает матрица: клетка горит, только если яркость
          // выше её порога — так край редеет узором, а не сплошным градиентом.
          const threshold = ((BAYER[(j & 3) * 4 + (i & 3)] ?? 0) + 0.5) / 16
          if (v < 0.55 && v / 0.55 < threshold) continue
          const size = cell * (0.3 + 0.5 * v)
          const o = (cell - size) / 2
          ctx.globalAlpha = 0.22 + 0.55 * v
          ctx.fillStyle = moon >= glow ? gold : green
          ctx.fillRect(x + o, y + o, size, size)
        }
      }
      ctx.globalAlpha = 1
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw)
    }

    const resize = () => {
      const r = box.getBoundingClientRect()
      w = Math.round(r.width)
      h = Math.round(r.height)
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      schedule()
    }

    readColors()
    const ro = new ResizeObserver(resize)
    ro.observe(box)
    // Тема переключается классом на <html> — перечитываем цвета.
    const mo = new MutationObserver(() => {
      readColors()
      schedule()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })

    const onMove = (e: PointerEvent) => {
      const r = box.getBoundingClientRect()
      px = e.clientX - r.left
      py = e.clientY - r.top
      schedule()
    }
    const onLeave = () => {
      px = -1e4
      py = -1e4
      schedule()
    }
    const live = window.matchMedia(
      "(pointer: fine) and (prefers-reduced-motion: no-preference)",
    ).matches
    if (live) {
      host.addEventListener("pointermove", onMove, { passive: true })
      host.addEventListener("pointerleave", onLeave)
    }

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mo.disconnect()
      host.removeEventListener("pointermove", onMove)
      host.removeEventListener("pointerleave", onLeave)
    }
  }, [])

  return (
    <div ref={boxRef} aria-hidden className={className}>
      {/* canvas — заменяемый элемент и по inset не растягивается: размер
          задаёт обёртка, холст занимает её целиком. */}
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  )
}
