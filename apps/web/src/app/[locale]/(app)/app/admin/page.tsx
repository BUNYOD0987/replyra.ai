import AdminSupportPanel from "@/components/app/AdminSupportPanel"
import PageHeader from "@/components/app/PageHeader"
import { getPlatformRole } from "@/lib/auth-server"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

/** Консоль поддержки. Гейт на сервере: admin или developer, иначе 404. */
export default async function AdminSupportPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)

  const role = await getPlatformRole()
  if (role !== "admin" && role !== "developer") notFound()

  const t = await getTranslations("adminSupport")
  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <AdminSupportPanel />
    </div>
  )
}
