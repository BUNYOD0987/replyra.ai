import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import StudioBoard from "@/components/app/StudioBoard"
import { serverApi } from "@/lib/api-server"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { Clapperboard } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * AI Studio — генерация видео из фото товара (Kie.ai → Kling).
 *
 * Серверная часть тянет статус и историю; вся работа — в StudioBoard.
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
  const { error } = await api.studio.status.get()
  if (error) {
    const status = Number(error.status)
    if (status === 401 || status === 403) return redirectToLogin(locale)
    return (
      <div>
        <PageHeader eyebrow="AI Studio" title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<Clapperboard className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  const [{ data: status }, { data: jobs }] = await Promise.all([
    api.studio.status.get(),
    api.studio.jobs.get(),
  ])

  return (
    <div>
      <PageHeader eyebrow="AI Studio" title={t("title")} subtitle={t("subtitle")} />
      <div className="p-4 pt-0 sm:p-6 sm:pt-0">
        <StudioBoard status={status ?? { ready: false, models: [] }} initialJobs={jobs ?? []} />
      </div>
    </div>
  )
}
