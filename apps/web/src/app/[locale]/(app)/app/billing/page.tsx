import BillingManager from "@/components/app/BillingManager"
import PageHeader from "@/components/app/PageHeader"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("billing"))
}

export default async function BillingPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("billingB")
  const loc = (["uz", "ru", "en"].includes(locale) ? locale : "uz") as "uz" | "ru" | "en"

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <BillingManager locale={loc} />
    </div>
  )
}
