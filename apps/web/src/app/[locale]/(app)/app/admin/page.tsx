import AdminSupportPanel from "@/components/app/AdminSupportPanel"
import PageHeader from "@/components/app/PageHeader"
import { getPlatformRole } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

/** Консоль поддержки. Гейт на сервере: admin или developer, иначе 404. */
// Заголовок вкладки — под тем же гейтом, что и сама страница: иначе
// посторонний получает 404 в теле, но «Админ-консоль» во вкладке. См.
// подробный комментарий в developer/page.tsx.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const role = await getPlatformRole()
  if (role !== "admin" && role !== "developer") return buildAppPageMetadata("404")
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("supportConsole"))
}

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
