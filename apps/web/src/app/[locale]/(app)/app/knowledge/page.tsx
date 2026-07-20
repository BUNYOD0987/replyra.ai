import KnowledgeGaps from "@/components/app/KnowledgeGaps"
import KnowledgeManager from "@/components/app/KnowledgeManager"
import PageHeader from "@/components/app/PageHeader"
import { getTranslations, setRequestLocale } from "next-intl/server"

export default async function KnowledgePage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("knowledge")

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <KnowledgeGaps />
      <KnowledgeManager />
    </div>
  )
}
