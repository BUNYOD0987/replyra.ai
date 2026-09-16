import AgentForm from "@/components/app/AgentForm"
import PageHeader from "@/components/app/PageHeader"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { ArrowLeft } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("agents"))
}

export default async function EditAgentPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>
}) {
  const { locale, id } = await params
  setRequestLocale(locale)
  const t = await getTranslations("agents")

  const user = await getUser()
  if (!user) return redirectToLogin(locale)

  const api = await serverApi()
  const { data: agent } = await api.agents({ id }).get()
  if (!agent || "error" in agent) notFound()

  return (
    <div className="max-w-2xl">
      <Link
        href="/app/agents"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {t("title")}
      </Link>

      <PageHeader title={`${t("fields.name")}: ${agent.name}`} />
      <AgentForm agent={agent} />
    </div>
  )
}
