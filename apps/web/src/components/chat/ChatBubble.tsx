import { cn } from "@/lib/utils"

/**
 * Пузырь переписки «Мессенджера» — один на лендинге, входе и в кабинете.
 * Клиент справа на зелёном, агент слева на белом: как в Telegram, где
 * свои сообщения справа, — владелец читает диалог глазами клиента.
 */
export default function ChatBubble({
  from,
  meta,
  lang,
  size = "md",
  className,
  bubbleClassName,
  style,
  children,
}: {
  from: "customer" | "agent"
  /** Строка под пузырём: время, источник ответа. */
  meta?: React.ReactNode
  lang?: string
  /** sm — для карточек кабинета, md — для лендинга и входа. */
  size?: "sm" | "md"
  className?: string
  /** Классы самого пузыря (у внешнего блока — className). */
  bubbleClassName?: string
  /** Для CSS-переменных анимации живого чата на главной. */
  style?: React.CSSProperties
  children: React.ReactNode
}) {
  const customer = from === "customer"
  return (
    <div
      style={style}
      className={cn(
        "flex flex-col gap-1",
        customer ? "max-w-[78%] items-end self-end" : "max-w-[84%] self-start",
        className,
      )}
    >
      <p
        lang={lang}
        className={cn(
          "leading-snug",
          size === "sm" ? "px-3.5 py-2.5 text-sm" : "px-4 py-3 text-[15px] lg:text-base",
          customer
            ? "rounded-[18px_18px_6px_18px] bg-online-soft"
            : "rounded-[18px_18px_18px_6px] border border-border bg-card",
          bubbleClassName,
        )}
      >
        {children}
      </p>
      {typeof meta === "string" ? (
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{meta}</span>
      ) : (
        meta
      )}
    </div>
  )
}
