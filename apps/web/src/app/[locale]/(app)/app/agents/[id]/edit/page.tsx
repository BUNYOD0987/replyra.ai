import AgentForm from "@/components/app/AgentForm"
import AgentTools from "@/components/app/AgentTools"
import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { Link } from "@/i18n/routing"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { getAgentById } from "@/lib/cabinet-data"
import { buildAppPageMetadata } from "@/lib/seo"
import { AlertCircle, ArrowLeft } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>
}) {
  const { locale, id } = await params
  // Удалённый или чужой агент — во вкладке «404», как и на странице, а не
  // название раздела, будто всё открылось. Запрос общий со страницей.
  const { error } = await getAgentById(id)
  if (error && Number(error.status) === 404) return buildAppPageMetadata("404")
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
  const tc = await getTranslations("common")

  const user = await getUser()
  if (!user) return redirectToLogin(locale)

  const { data: agent, error } = await getAgentById(id)
  if (error) {
    // 404 — агента нет (удалён, чужой, опечатка в id); нет сессии — на вход;
    // остальное — сбой API. Раньше любая ошибка превращалась в «Такой
    // страницы нет», и владелец думал, что агент пропал.
    const status = Number(error.status)
    if (status === 404) notFound()
    if (status === 401 || status === 403) return redirectToLogin(locale)
    return (
      <div className="max-w-2xl">
        <PageHeader title={t("title")} />
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }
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
      {/* Инструменты — только у существующего агента: привязывать вебхук к
          ещё не созданному не к чему. */}
      <div className="mt-6">
        <AgentTools agent={agent} />
      </div>
    </div>
  )
}
