import { cn } from "@/lib/utils"

/**
 * Словесный знак «replyra.ai» — точка золотая, остальное цветом текста.
 *
 * Знак «R» (Logo.tsx) остаётся иконкой приложения: фавиконка, превью ссылок,
 * свёрнутое меню. В интерфейсе имя читается сразу, а золото в одной точке —
 * единственное место бренда рядом с чёрными действиями и зелёным «онлайн».
 */
export default function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline font-extrabold tracking-[-0.02em]", className)}>
      replyra<span className="text-brand">.</span>ai
    </span>
  )
}
