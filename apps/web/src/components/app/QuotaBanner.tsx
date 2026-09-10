import { AlertTriangle } from "lucide-react"
import { getTranslations } from "next-intl/server"
import Link from "next/link"

/**
 * Предупреждение о квоте на дашборде.
 *
 * Карточка в сайдбаре хороша для «сколько осталось», но исчерпание квоты — это
 * авария: агент перестаёт отвечать клиентам, а владелец узнавал об этом от
 * самих клиентов. Такое надо показывать в лоб на главной странице.
 *
 * Порог 80% выбран, чтобы успеть отреагировать: на free это 100 сообщений
 * запаса, на business — три тысячи.
 */
export default async function QuotaBanner({
  locale,
  quota,
  usage,
}: {
  locale: string
  quota: number
  usage: number
}) {
  if (quota === 0) return null // enterprise: безлимит
  const ratio = usage / quota
  if (ratio < 0.8) return null

  const t = await getTranslations("dashboard")
  const out = usage >= quota
  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-2xl border px-5 py-4 ${
        out ? "border-destructive/40 bg-destructive/5" : "border-amber-500/40 bg-amber-500/5"
      }`}
    >
      <AlertTriangle
        className={`h-5 w-5 shrink-0 ${out ? "text-destructive" : "text-amber-500"}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">
          {out ? t("quotaOutTitle") : t("quotaSoonTitle")}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {out ? t("quotaOutDesc") : t("quotaSoonDesc", { left: quota - usage })}
        </p>
      </div>
      <Link
        href={`/${locale}/app/billing`}
        className="shrink-0 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
      >
        {t("quotaCta")}
      </Link>
    </div>
  )
}
