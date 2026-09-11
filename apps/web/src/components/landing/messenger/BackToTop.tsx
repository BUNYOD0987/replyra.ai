"use client"

/**
 * Огромное имя в подвале (footer.design) — кнопка «наверх»: у курсора
 * всплывает подсказка из data-cursor (CursorLabel), клик плавно везёт к
 * началу страницы.
 */
export default function BackToTop({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-cursor={label}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className={className}
    >
      {children}
    </button>
  )
}
