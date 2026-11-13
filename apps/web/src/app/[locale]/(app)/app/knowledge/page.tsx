import KnowledgeGaps from "@/components/app/KnowledgeGaps"
import KnowledgeManager from "@/components/app/KnowledgeManager"
import KnowledgeUploadButton from "@/components/app/KnowledgeUploadButton"
import PageHeader from "@/components/app/PageHeader"
import SetupSteps from "@/components/app/SetupSteps"
import { serverApi } from "@/lib/api-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("knowledge"))
}

export default async function KnowledgePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const { locale } = await params
  const { from } = await searchParams
  setRequestLocale(locale)
  const t = await getTranslations("knowledge")

  // Чек-лист передаёт from=onboarding: после разбора файла открываем песочницу
  // самого нового агента (список отсортирован по дате создания).
  let onboardingAgentId: string | null = null
  if (from === "onboarding") {
    try {
      const { data } = await (await serverApi()).agents.get()
      const first = Array.isArray(data) ? (data[0] as { id?: string } | undefined) : undefined
      onboardingAgentId = first?.id ?? null
    } catch {
      onboardingAgentId = null
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {from === "onboarding" && (
        <div className="-mb-6 max-w-2xl">
          <SetupSteps current="knowledge" />
        </div>
      )}
      <PageHeader
        className="mb-1 lg:mb-3"
        title={from === "onboarding" ? t("onboardingTitle") : t("title")}
        subtitle={from === "onboarding" ? t("onboardingSubtitle") : t("subtitle")}
        action={<KnowledgeUploadButton label={t("uploadFile")} />}
      />
      <KnowledgeManager onboardingAgentId={onboardingAgentId} />
      <KnowledgeGaps />
    </div>
  )
}
