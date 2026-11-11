import PageHeader from "@/components/app/PageHeader"
import QrPlacard from "@/components/app/QrPlacard"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

// Auth-гард уже в (app)/layout.tsx; список ботов табличка грузит сама.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "qrPlacard" })
  return buildAppPageMetadata(t("title"))
}

export default async function QrPlacardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ bot?: string; widget?: string }>
}) {
  const { locale } = await params
  const { bot, widget } = await searchParams
  setRequestLocale(locale)
  const t = await getTranslations("qrPlacard")
  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("sub")} className="print:hidden" />
      <QrPlacard initialTargetId={bot ?? widget} />
    </div>
  )
}
