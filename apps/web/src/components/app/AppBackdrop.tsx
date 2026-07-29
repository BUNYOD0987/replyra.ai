"use client"

import { useTheme } from "@/components/layout/ThemeProvider"
import { useEffect, useRef } from "react"

/**
 * Живой фон приложения. Тёмная тема — звёздная ночь лендинга: мерцающие
 * звёзды, тёплое зарево и редкая падающая звезда. Светлая — медленная
 * золотая аврора: облака света плывут, как солнце сквозь занавеску.
 *
 * Канвас сам рисует и базовый цвет (SidebarInset прозрачный), поэтому фон
 * всегда согласован с темой. Бережный к ресурсам: ~30 fps, сон на скрытой
 * вкладке, при prefers-reduced-motion — один статичный кадр без движения.
 */
export default function AppBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null)
  const { resolvedTheme } = useTheme()

  useEffect(() => {
    const cv = ref.current
    const ctx = cv?.getContext("2d")
    if (!cv || !ctx) return

    // Пока провайдер темы не определил тему — не рисуем вовсе: эффект перезапустится.
    if (!resolvedTheme) return

    const dark = resolvedTheme === "dark"
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let disposed = false
    let raf = 0
    let W = 0
    let H = 0

    // Базовый цвет прибит к теме, а не читается из getComputedStyle: чтение
    // гонялось с применением класса темы провайдером — канвас запоминал цвет
    // ПРЕДЫДУЩЕЙ темы, и тёмный интерфейс оказывался на белой подложке
    // (белый заголовок исчезал). Значения — копия --background из globals.css.
    const base = dark ? "#0a0a0a" : "#fafafa"

    const fit = () => {
      W = cv.width = Math.round(window.innerWidth * dpr)
      H = cv.height = Math.round(window.innerHeight * dpr)
    }
    fit()

    // Тёмная тема: звёзды + зарево + метеор
    const stars = Array.from({ length: 130 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: (0.5 + Math.random() * 1.4) * dpr,
      tw: 2 + Math.random() * 5,
      ph: Math.random() * Math.PI * 2,
    }))
    let meteor: { x: number; y: number; vx: number; vy: number; life: number } | null = null
    let nextMeteorAt = 5000

    const drawDark = (t: number) => {
      ctx.fillStyle = base
      ctx.fillRect(0, 0, W, H)
      const glow = ctx.createRadialGradient(W * 0.85, H * 1.1, 0, W * 0.85, H * 1.1, H * 0.9)
      glow.addColorStop(0, "rgba(246,183,92,0.10)")
      glow.addColorStop(1, "rgba(246,183,92,0)")
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, W, H)
      for (const s of stars) {
        const a = reduced
          ? 0.7
          : 0.3 + 0.7 * (0.5 + 0.5 * Math.sin((t / 1000 / s.tw) * Math.PI * 2 + s.ph))
        ctx.globalAlpha = a * 0.8
        ctx.fillStyle = "#dbe6ff"
        ctx.beginPath()
        ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      if (!reduced) {
        if (!meteor && t > nextMeteorAt) {
          meteor = {
            x: (0.15 + Math.random() * 0.6) * W,
            y: -20 * dpr,
            vx: 4.5 * dpr,
            vy: 3.2 * dpr,
            life: 1,
          }
        }
        if (meteor) {
          meteor.x += meteor.vx
          meteor.y += meteor.vy
          meteor.life -= 0.012
          const tail = ctx.createLinearGradient(
            meteor.x,
            meteor.y,
            meteor.x - meteor.vx * 14,
            meteor.y - meteor.vy * 14,
          )
          tail.addColorStop(0, `rgba(255,220,160,${Math.max(meteor.life, 0) * 0.9})`)
          tail.addColorStop(1, "rgba(255,220,160,0)")
          ctx.strokeStyle = tail
          ctx.lineWidth = 1.6 * dpr
          ctx.beginPath()
          ctx.moveTo(meteor.x, meteor.y)
          ctx.lineTo(meteor.x - meteor.vx * 14, meteor.y - meteor.vy * 14)
          ctx.stroke()
          if (meteor.life <= 0 || meteor.y > H + 40 * dpr) {
            meteor = null
            nextMeteorAt = t + 6000 + Math.random() * 8000
          }
        }
      }
    }

    // Светлая тема: три облака золотого света в медленном дрейфе
    const blobs = [
      { x: 0.15, y: 0.08, r: 0.5, a: 0.055, sx: 17, sy: 23 },
      { x: 0.85, y: 0.18, r: 0.45, a: 0.05, sx: 21, sy: 19 },
      { x: 0.5, y: 0.95, r: 0.55, a: 0.045, sx: 19, sy: 25 },
    ]

    const drawLight = (t: number) => {
      ctx.fillStyle = base
      ctx.fillRect(0, 0, W, H)
      for (const b of blobs) {
        const ox = reduced ? 0 : Math.sin((t / 1000 / b.sx) * Math.PI * 2) * 0.06
        const oy = reduced ? 0 : Math.cos((t / 1000 / b.sy) * Math.PI * 2) * 0.05
        const cx = (b.x + ox) * W
        const cy = (b.y + oy) * H
        const r = b.r * Math.max(W, H)
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
        g.addColorStop(0, `rgba(201,150,46,${b.a})`)
        g.addColorStop(1, "rgba(201,150,46,0)")
        ctx.fillStyle = g
        ctx.fillRect(0, 0, W, H)
      }
    }

    const draw = dark ? drawDark : drawLight
    let last = 0
    const loop = (t: number) => {
      if (disposed) return
      raf = requestAnimationFrame(loop)
      if (t - last < 33) return // фону хватает ~30 fps
      last = t
      draw(t)
    }

    const start = () => {
      cancelAnimationFrame(raf)
      if (reduced) draw(0)
      else raf = requestAnimationFrame(loop)
    }
    start()

    const onResize = () => {
      fit()
      if (reduced) draw(0)
    }
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf)
      else start()
    }
    window.addEventListener("resize", onResize)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", onResize)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [resolvedTheme])

  // aria-hidden, а не role="presentation": <canvas> — интерактивный элемент,
  // и перевешивать ему презентационную роль правило (справедливо) запрещает.
  // Фон декоративный и не содержит ничего, что нужно озвучивать, поэтому его
  // просто убираем из дерева доступности — так же, как canvas на лендинге.
  // tabIndex={-1} рядом с aria-hidden обязателен: <canvas> считается
  // фокусируемым, а спрятанный от скринридера, но достижимый с клавиатуры
  // элемент — ловушка фокуса «в никуда».
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      tabIndex={-1}
      className="pointer-events-none fixed inset-0 z-0"
    />
  )
}
