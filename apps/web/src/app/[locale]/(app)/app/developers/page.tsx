import DeveloperConsole from "@/components/app/DeveloperConsole"
import PageHeader from "@/components/app/PageHeader"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("developers"))
}

export default async function DevelopersPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("developersB")
  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DeveloperConsole />
    </div>
  )
}
