import OrdersList from "@/components/app/OrdersList"
import PageHeader from "@/components/app/PageHeader"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

// Auth-гард уже в (app)/layout.tsx; заказы список грузит сам.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "orders" })
  return buildAppPageMetadata(t("title"))
}

export default async function OrdersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("orders")
  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("sub")} />
      <OrdersList />
    </div>
  )
}
