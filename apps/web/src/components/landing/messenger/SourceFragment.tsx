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
      {/* Имя файла важнее подписи: не влезают в строку — подпись уходит на
          вторую целиком, а имя остаётся полным. Было наоборот: на телефоне
          (390, /uz) имя резалось до «Narxlar…», а «javob shu yerdan olingan»
          стояла целиком. Бейдж и имя — одним блоком, чтобы при переносе не
          разойтись; имя обрезается, только если длиннее всей строки. */}
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-b border-border px-3.5 py-2 text-[12.5px]">
        <span className="flex min-w-0 items-center gap-2">
          {ext && (
            <span className="grid h-4 min-w-6 shrink-0 place-items-center rounded-[4px] bg-foreground px-1 text-[11px] font-extrabold tracking-wide text-background">
              {ext}
            </span>
          )}
          <span className="min-w-0 truncate font-semibold">{source}</span>
        </span>
        {label && <span className="ml-auto shrink-0 text-muted-foreground">{label}</span>}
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
