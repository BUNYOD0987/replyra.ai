import AnalyticsCharts from "@/components/app/AnalyticsCharts"
import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { serverApi } from "@/lib/api-server"
import { redirectToLogin } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { AlertCircle } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

// Auth-гард уже в (app)/layout.tsx; ветка ошибки ниже ловит 401/403 сама.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("analytics"))
}

export default async function AnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("analyticsB")
  const tc = await getTranslations("common")

  const api = await serverApi()
  // Окно по умолчанию (30 дней) считается тем же эндпоинтом, что и остальные:
  // одна формула вместо «контакты за 7, задержка за 14, каналы за 30».
  const [overview, window30] = await Promise.all([
    api.metrics.overview.get(),
    api.metrics.trend.get({ query: { days: "30" } }),
  ])
  const { data, error } = overview

  if (error || !data || window30.error || !window30.data) {
    const status = Number(error?.status ?? window30.error?.status)
    if (status === 401 || status === 403) {
      return redirectToLogin(locale)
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
      <AnalyticsCharts kpis={data.kpis} initialWindow={window30.data} />
    </div>
  )
}
