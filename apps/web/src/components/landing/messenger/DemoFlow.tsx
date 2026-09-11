import { cn } from "@/lib/utils"
import { FileSearch, FileText, type LucideIcon, MessageCircle, NotebookPen } from "lucide-react"
import { getTranslations } from "next-intl/server"

/**
 * Путь вопроса — схема в духе Architect («In your content? → yes / no»), но
 * про то, что агент Replyra делает на самом деле (packages/ai/src/
 * knowledge-context.ts): нашёл в документах — отвечает сам; не нашёл — не
 * выдумывает, обещает уточнить у коллеги и записывает вопрос владельцу в
 * «О чём спрашивают, а ответа нет». Ветка «да» подсвечивается, когда демо
 * рядом получило ответ: `.demo:has([data-answered])` в globals.css, без JS.
 */
export default async function DemoFlow() {
  const t = await getTranslations("home.demo")
  return (
    <figure aria-label={t("flowCheck")} className="flex flex-col items-start text-[14px]">
      <Node icon={MessageCircle}>{t("flowQuestion")}</Node>
      <span aria-hidden className="ml-6 h-4 w-px bg-border" />
      <Node icon={FileSearch} className="font-semibold">
        {t("flowCheck")}
      </Node>
      <div className="flex w-full flex-col gap-3 pt-3 pl-6">
        <Branch tag={t("flowYes")} icon={FileText} className="flow-yes">
          {t("flowYesText")}
        </Branch>
        <Branch tag={t("flowNo")} icon={NotebookPen} last>
          {t("flowNoText")}
        </Branch>
      </div>
    </figure>
  )
}

function Node({
  icon: Icon,
  className,
  children,
}: {
  icon: LucideIcon
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "flow-node inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 leading-snug transition-colors duration-500",
        className,
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span>{children}</span>
    </div>
  )
}

/**
 * Ветка: горизонталь от общей вертикали к тегу «да/нет» и узлу. Вертикаль
 * рисует каждая ветка сама (after): у последней — только до своей
 * горизонтали, поэтому линия не торчит вниз.
 */
function Branch({
  tag,
  icon,
  last,
  className,
  children,
}: {
  tag: string
  icon: LucideIcon
  last?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "relative flex items-start gap-2 pl-7",
        "before:absolute before:top-[21px] before:left-0 before:h-px before:w-7 before:bg-border before:transition-colors before:duration-500",
        "after:absolute after:-top-3 after:left-0 after:w-px after:bg-border after:transition-colors after:duration-500",
        last ? "after:h-[34px]" : "after:bottom-0",
        className,
      )}
    >
      <span className="flow-tag mt-3 shrink-0 rounded-full border border-border bg-card px-2 py-px text-[11px] font-semibold text-muted-foreground transition-colors duration-500">
        {tag}
      </span>
      <Node icon={icon}>{children}</Node>
    </div>
  )
}
