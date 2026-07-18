import AnalyticsCharts from "@/components/app/AnalyticsCharts"
import DemoBadge from "@/components/app/DemoBadge"
import PageHeader from "@/components/app/PageHeader"
import { getTranslations, setRequestLocale } from "next-intl/server"

export default async function AnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("analyticsB")

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DemoBadge />
      <AnalyticsCharts />
    </div>
  )
}
