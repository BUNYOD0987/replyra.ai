import { cn } from "@/lib/utils"

/**
 * Карточка «откуда ответ»: строка документа, по которой агент ответил.
 * Вид — ContextCards из Beautiful UI (MIT): шапка с бейджем типа файла, ниже
 * сам фрагмент. Без хуков — годится и в серверный первый экран, и в
 * клиентское демо.
 */
export default function SourceFragment({
  source,
  text,
  label,
  lang,
  className,
  style,
}: {
  source: string
  text: string
  label?: string
  lang?: string
  className?: string
  style?: React.CSSProperties
}) {
  const ext = source.includes(".") ? (source.split(".").pop() ?? "").slice(0, 4).toUpperCase() : ""
  return (
    <figure
      style={style}
      className={cn(
        "w-full max-w-[88%] self-start overflow-hidden rounded-2xl border border-border bg-card",
        className,
      )}
    >
      <figcaption className="flex items-center gap-2 border-b border-border px-3.5 py-2 text-[12.5px]">
        {ext && (
          <span className="grid h-4 min-w-6 place-items-center rounded-[4px] bg-foreground px-1 text-[8px] font-extrabold tracking-wide text-background">
            {ext}
          </span>
        )}
        <span className="min-w-0 truncate font-semibold">{source}</span>
        {label && <span className="ml-auto shrink-0 pl-2 text-muted-foreground">{label}</span>}
      </figcaption>
      <blockquote
        lang={lang}
        className="px-3.5 py-2.5 text-[13px] leading-relaxed text-muted-foreground"
      >
        {text}
      </blockquote>
    </figure>
  )
}
