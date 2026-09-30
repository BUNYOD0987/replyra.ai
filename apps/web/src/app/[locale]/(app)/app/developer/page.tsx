import AdminPanel from "@/components/app/AdminPanel"
import PageHeader from "@/components/app/PageHeader"
import { getPlatformRole } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

/**
 * Platform-admin panel. Gated on the server: a non-admin (or signed-out) user
 * gets a 404 — the page never renders and reveals nothing. The API re-checks
 * ADMIN_EMAILS on every data call, so this is defence in depth, not the only
 * gate.
 */
/**
 * Заголовок вкладки — только тем, кому страница вообще доступна.
 *
 * generateMetadata выполняется независимо от того, вызовет ли страница
 * notFound(). Без этой проверки посторонний видел 404 в теле, но «Developer-
 * консоль» в заголовке вкладки — то есть страница всё-таки сообщала, что по
 * этому адресу что-то есть, вопреки обещанию выше. Постороннему — «404», как
 * у любого несуществующего адреса кабинета: общий заголовок сайта над
 * страницей «Такой страницы нет» выглядел так, будто что-то открылось.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  if ((await getPlatformRole()) !== "developer") return buildAppPageMetadata("404")
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("admin"))
}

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
