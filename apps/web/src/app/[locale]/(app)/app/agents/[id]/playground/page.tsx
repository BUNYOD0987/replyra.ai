import PageHeader from "@/components/app/PageHeader"
import Playground from "@/components/app/Playground"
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
  return buildAppPageMetadata(t("promptStudio"))
}

export default async function PlaygroundPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>
}) {
  const { locale, id } = await params
  setRequestLocale(locale)
  const t = await getTranslations("promptStudio")
  const ta = await getTranslations("agents")

  const user = await getUser()
  if (!user) return redirectToLogin(locale)

  const api = await serverApi()
  const { data: agent } = await api.agents({ id }).get()
  if (!agent || "error" in agent) notFound()

  return (
    <div className="max-w-3xl">
      <Link
        href="/app/agents"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {ta("title")}
      </Link>

      <PageHeader title={t("title")} subtitle={`${agent.name} — ${t("test")}`} />
      <Playground agentId={agent.id} agentName={agent.name} />
    </div>
  )
}
