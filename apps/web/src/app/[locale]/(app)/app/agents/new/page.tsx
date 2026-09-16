import AgentForm from "@/components/app/AgentForm"
import AgentLimitNotice from "@/components/app/AgentLimitNotice"
import PageHeader from "@/components/app/PageHeader"
import { Link } from "@/i18n/routing"
import { agentLimit } from "@/lib/agent-limit"
import { serverApi } from "@/lib/api-server"
import { getSubscription } from "@/lib/cabinet-data"
import { buildAppPageMetadata } from "@/lib/seo"
import { ArrowLeft } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "agents" })
  return buildAppPageMetadata(t("newTitle"))
}

/** Сколько агентов у воркспейса; null — если API не ответил. */
async function agentCount(): Promise<number | null> {
  try {
    const { data } = await (await serverApi()).agents.get()
    return Array.isArray(data) ? data.length : null
  } catch {
    return null
  }
}

export default async function NewAgentPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("agents")

  // Сюда ведут панель, верхняя панель, чек-лист и подключение каналов — лимит
  // тарифа проверяем на самой странице, а не в каждой ссылке. Подписка уже
  // загружена layout-ом (кэш рендера), лишний запрос — только список агентов.
  // Сбой любого запроса — показываем форму: API всё равно проверит лимит.
  const [sub, count] = await Promise.all([getSubscription(), agentCount()])
  const limit = count === null ? null : agentLimit(sub, count, locale)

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
      {limit?.reached ? (
        <AgentLimitNotice limit={limit.limit} upsellPlan={limit.upsellPlan} explain />
      ) : (
        <AgentForm />
      )}
    </div>
  )
}
