import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import StudioClient from "@/components/app/StudioClient"
import { serverApi } from "@/lib/api-server"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { Clapperboard } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * AI Studio — генерация видео из фото товара (Kie.ai → Kling).
 *
 * Серверная часть тянет статус и историю; вся работа — в StudioClient.
 * Раздел включается в .env.deploy флагом NEXT_PUBLIC_VIDEO_READY и требует
 * KIE_API_KEY на стороне API: без ключа страница честно говорит, что студия
 * ещё не подключена.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("studio"))
}

export default async function StudioPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("studioB")
  const tc = await getTranslations("common")

  const user = await getUser()
  if (!user) return redirectToLogin(locale)

  const api = await serverApi()
  const { error } = await api.video.status.get()
  if (error) {
    const status = Number(error.status)
    if (status === 401 || status === 403) return redirectToLogin(locale)
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<Clapperboard className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  const [{ data: status }, { data: jobs }] = await Promise.all([
    api.video.status.get(),
    api.video.jobs.get(),
  ])

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="p-4 pt-0 sm:p-6 sm:pt-0">
        <StudioClient
          status={status ?? { ready: false, models: {}, durations: [] }}
          initialJobs={jobs ?? []}
        />
      </div>
    </div>
  )
}
