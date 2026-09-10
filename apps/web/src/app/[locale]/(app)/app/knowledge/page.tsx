import KnowledgeGaps from "@/components/app/KnowledgeGaps"
import KnowledgeManager from "@/components/app/KnowledgeManager"
import KnowledgeUploadButton from "@/components/app/KnowledgeUploadButton"
import PageHeader from "@/components/app/PageHeader"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("knowledge"))
}

export default async function KnowledgePage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("knowledge")

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="mb-1 lg:mb-3"
        title={t("title")}
        subtitle={t("subtitle")}
        action={<KnowledgeUploadButton label={t("uploadFile")} />}
      />
      <KnowledgeManager />
      <KnowledgeGaps />
    </div>
  )
}
