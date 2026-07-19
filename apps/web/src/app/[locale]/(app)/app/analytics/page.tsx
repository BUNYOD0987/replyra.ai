import AnalyticsCharts from "@/components/app/AnalyticsCharts"
import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { serverApi } from "@/lib/api-server"
import { getUser } from "@/lib/auth-server"
import { AlertCircle } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { redirect } from "next/navigation"

export default async function AnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const user = await getUser()
  if (!user) redirect(`/${locale}/login`)
  const t = await getTranslations("analyticsB")
  const tc = await getTranslations("common")

  const api = await serverApi()
  const { data, error } = await api.metrics.overview.get()

  if (error || !data) {
    const status = Number(error?.status)
    if (status === 401 || status === 403) {
      redirect(`/${locale}/login`)
    }
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <AnalyticsCharts kpis={data.kpis} channels={data.channels} initialTrend={data.trend} />
    </div>
  )
}
