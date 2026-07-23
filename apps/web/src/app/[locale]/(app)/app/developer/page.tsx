import AdminPanel from "@/components/app/AdminPanel"
import PageHeader from "@/components/app/PageHeader"
import { getPlatformRole } from "@/lib/auth-server"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

/**
 * Platform-admin panel. Gated on the server: a non-admin (or signed-out) user
 * gets a 404 — the page never renders and reveals nothing. The API re-checks
 * ADMIN_EMAILS on every data call, so this is defence in depth, not the only
 * gate.
 */
export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)

  if ((await getPlatformRole()) !== "developer") notFound()

  const t = await getTranslations("adminB")
  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <AdminPanel />
    </div>
  )
}
