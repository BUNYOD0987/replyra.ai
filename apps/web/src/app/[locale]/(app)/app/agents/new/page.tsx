import AgentForm from "@/components/app/AgentForm"
import PageHeader from "@/components/app/PageHeader"
import { Link } from "@/i18n/routing"
import { buildAppPageMetadata } from "@/lib/seo"
import { ArrowLeft } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "agents" })
  return buildAppPageMetadata(t("newTitle"))
}

export default async function NewAgentPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("agents")

  return (
    <div className="max-w-2xl">
      <Link
        href="/app/agents"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {t("title")}
      </Link>

      <PageHeader title={t("newTitle")} />
      <AgentForm />
    </div>
  )
}
