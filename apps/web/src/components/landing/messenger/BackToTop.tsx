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
    // Имя кнопки начинается с видимого текста «replyra»: читалка называет
    // то же, что видно, а низкоконтрастное огромное слово скрыто от неё.
    <button
      type="button"
      aria-label={`replyra — ${label}`}
      data-cursor={label}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className={className}
    >
      <span aria-hidden>{children}</span>
    </button>
  )
}
