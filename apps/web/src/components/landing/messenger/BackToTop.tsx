"use client"

import { cn } from "@/lib/utils"
import { ArrowUp } from "lucide-react"

const toTop = () => window.scrollTo({ top: 0, behavior: "smooth" })

/**
 * «Наверх» в подвале — обычная видимая кнопка с подписью. Раньше единственным
 * ярлыком этой функции было огромное бледное «replyra» (контраст 1,2:1): кнопку
 * не находили глазами, а axe на каждой странице с подвалом выдавал serious.
 */
export default function BackToTop({ label, className }: { label: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={toTop}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 font-semibold text-foreground/80 transition-colors hover:text-foreground",
        className,
      )}
    >
      <ArrowUp className="size-4" aria-hidden />
      {label}
    </button>
  )
}

/**
 * Огромное имя в подвале (footer.design) — декор. Клик мышью по нему тоже
 * везёт наверх (у курсора всплывает подсказка из data-cursor, см.
 * CursorLabel), но для клавиатуры и читалки это дубль видимой BackToTop,
 * поэтому кнопка вне порядка Tab и скрыта от читалки.
 *
 * Слово — в ::before из data-word: это логотип, требование контраста к нему
 * не относится (WCAG 1.4.3, «Logotypes»), а текст псевдоэлемента axe не
 * проверяет — иначе бледный декор давал бы serious на каждой странице.
 */
export function GiantWordmark({ label, className }: { label: string; className?: string }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden
      data-cursor={label}
      data-word="replyra"
      onClick={toTop}
      className={cn("before:content-[attr(data-word)]", className)}
    />
  )
}
