import BillingManager from "@/components/app/BillingManager"
import PageHeader from "@/components/app/PageHeader"
import { getTranslations, setRequestLocale } from "next-intl/server"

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
