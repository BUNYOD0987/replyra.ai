import AgentsBoard from "@/components/app/AgentsBoard"
import EmptyState from "@/components/app/EmptyState"
import NewAgentSheet from "@/components/app/NewAgentSheet"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { agentLimit } from "@/lib/agent-limit"
import { serverApi } from "@/lib/api-server"
import { getUser } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { Bot } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { redirect } from "next/navigation"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("agents"))
}

export default async function AgentsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("agents")
  const tc = await getTranslations("common")

  const user = await getUser()
  if (!user) redirect(`/${locale}/login`)

  const api = await serverApi()
  const [{ data: agents, error }, subRes] = await Promise.all([
    api.agents.get(),
    api.billing.subscription.get(),
  ])
  if (error) {
    // Only auth failures go to login; anything else is an API problem.
    if (error.status === 401 || error.status === 403) {
      redirect(`/${locale}/login`)
    }
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  const limit = agentLimit(subRes.data, agents?.length ?? 0, locale)

  return (
    <div>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={<NewAgentSheet label={t("new")} limit={limit} />}
      />

      {!agents || agents.length === 0 ? (
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title={t("empty")}
          action={<NewAgentSheet label={t("new")} />}
        />
      ) : (
        <AgentsBoard agents={agents} limit={limit} />
      )}
    </div>
  )
}
