import ActivityFeed from "@/components/app/ActivityFeed"
import ChannelsCard from "@/components/app/ChannelsCard"
import DashboardChart from "@/components/app/DashboardChart"
import EmptyState from "@/components/app/EmptyState"
import KpiCard from "@/components/app/KpiCard"
import OnboardingChecklist from "@/components/app/OnboardingChecklist"
import PageHeader from "@/components/app/PageHeader"
import QuotaBanner from "@/components/app/QuotaBanner"
import RecentConversations from "@/components/app/RecentConversations"
import RetryButton from "@/components/app/RetryButton"
import { serverApi } from "@/lib/api-server"
import { getUser } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { AlertCircle } from "lucide-react"
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server"
import { redirect } from "next/navigation"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("dashboard"))
}

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const user = await getUser()
  if (!user) redirect(`/${locale}/login`)
  const t = await getTranslations("dashboard")
  const tc = await getTranslations("common")
  const format = await getFormatter()

  const api = await serverApi()
  // Параллельно: подписка нужна для предупреждения о квоте, и ждать её
  // последовательно значит добавить целый round-trip к первому экрану.
  const [{ data, error }, subRes] = await Promise.all([
    api.metrics.overview.get(),
    api.billing.subscription.get(),
  ])
  const sub = subRes.data as { messageQuota: number; usage: number } | undefined
  if (error) {
    // Only auth failures go to login; anything else is an API problem.
    // Number() cast: Eden's per-route error union only statically includes
    // codes from the auth macro/validation (401 | 422) here, not the 403
    // NO_WORKSPACE case produced by the API's generic onError handler.
    const status = Number(error.status)
    if (status === 401 || status === 403) {
      redirect(`/${locale}/login`)
    }
    return (
      <div className="space-y-6">
        <PageHeader title={t("welcome", { name: user.name ?? "" })} subtitle={t("subtitle")} />

        {sub && <QuotaBanner locale={locale} quota={sub.messageQuota} usage={sub.usage} />}
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  const { kpis, trend, channels, activity, recentConversations } = data
  // setup появился в API позже веба, а деплоятся они раздельно: Vercel
  // выкатывает фронт сразу после push, API — вручную через deploy.sh. Пока
  // прод-API старый, поля просто нет, и `setup.channels` уронил бы дашборд
  // всем. Нет поля — ведём себя как раньше, без онбординга.
  const setup = (data as { setup?: { agents: number; knowledge: number; channels: number } }).setup
  // Пустое рабочее пространство: показывать метрики и график не по чему, и
  // четыре нуля выглядят как сломанный продукт. Пока не пришёл первый диалог,
  // дашборд — это инструкция к запуску, а не отчёт.
  const isFresh = Boolean(setup) && kpis.chats === 0 && setup?.channels === 0
  // Суффикс был зашит латинской «s» — в русском и узбекском интерфейсе на
  // плитке стояло «120s». Заодно минуты: две минуты читаются как «2 мин», а
  // не как трёхзначное число секунд, которое надо делить в уме.
  const latency =
    kpis.avgLatencySec == null
      ? { value: "—", unit: undefined }
      : kpis.avgLatencySec < 60
        ? { value: String(kpis.avgLatencySec), unit: t("units.sec") }
        : { value: String(Math.round(kpis.avgLatencySec / 60)), unit: t("units.min") }
  // null означает «в прошлом периоде не было ничего»: рост с нуля до сотни
  // диалогов раньше подписывался «+0% · Без изменений за период» — ровно
  // тогда, когда владельцу важнее всего увидеть результат.
  const chatsDelta = kpis.deltas.chats
  const chatsInsight =
    chatsDelta == null
      ? t("insights.first")
      : chatsDelta > 0
        ? t("insights.up")
        : chatsDelta < 0
          ? t("insights.down")
          : t("insights.flat")

  const channelLabels: Record<string, string> = {
    web: t("channels.web"),
    widget: t("channels.widget"),
    telegram: t("channels.telegram"),
    instagram: t("channels.instagram"),
    whatsapp: t("channels.whatsapp"),
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t("welcome", { name: user.name ?? "" })} subtitle={t("subtitle")} />

      {setup && (setup.agents === 0 || setup.knowledge === 0 || setup.channels === 0) && (
        <OnboardingChecklist locale={locale} setup={setup} compact={kpis.chats > 0} />
      )}

      {isFresh ? null : (
        // Одна полоса вместо четырёх карточек: gap-px поверх фона-рамки рисует
        // волосяные разделители, поэтому метрики читаются как шапка сводки, а
        // не как четыре блока, равных по весу графику и таблице ниже.
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border lg:grid-cols-4">
          <KpiCard
            label={t("stats.chats")}
            value={String(kpis.chats)}
            delta={chatsDelta ?? undefined}
            insight={chatsInsight}
          />
          {/* Подпись описывает, ЧТО за число, а не выдуманную динамику.
              Здесь стояло «Без изменений за период» — на обеих плитках и
              всегда, независимо от данных. Владелец, у которого контакты
              выросли с нуля до двух, читал под ними «без изменений» и делал
              вывод, что агент не работает. Дельту для этих величин никто не
              считает, поэтому и говорить о ней нечего. */}
          <KpiCard
            label={t("stats.leads")}
            value={String(kpis.contacts)}
            insight={t("insights.contactsWindow")}
          />
          <KpiCard
            label={t("stats.agents")}
            value={String(kpis.activeAgents)}
            insight={t("insights.agentsNow")}
          />
          <KpiCard
            label={t("stats.response")}
            value={latency.value}
            unit={latency.unit}
            deltaGoodWhenUp={false}
            insight={t("insights.latency")}
          />
        </div>
      )}

      {isFresh ? null : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <DashboardChart initialData={trend} />
          </div>
          <div className="space-y-4">
            <ChannelsCard
              title={t("channels.title")}
              emptyLabel={t("channels.empty")}
              channels={channels}
              labels={channelLabels}
            />
            <ActivityFeed
              title={t("recentActivity")}
              emptyLabel={t("activity.emptyActivity")}
              items={activity}
              formatTime={(iso) => format.relativeTime(new Date(iso))}
              render={(a) =>
                a.type === "agentCreated"
                  ? t("activity.agentCreated", { name: a.label })
                  : a.type === "docUploaded"
                    ? t("activity.docUploaded", { name: a.label })
                    : t("activity.conversationStarted", {
                        name: a.label || channelLabels[a.channel ?? ""] || a.channel || "",
                      })
              }
            />
          </div>
        </div>
      )}

      {isFresh ? null : (
        <RecentConversations
          title={t("recent.title")}
          viewAllLabel={t("recent.viewAll")}
          emptyLabel={t("recent.empty")}
          columns={{
            contact: t("recent.contact"),
            channel: t("recent.channel"),
            agent: t("recent.agent"),
            status: t("recent.status"),
            time: t("recent.time"),
          }}
          channelLabels={channelLabels}
          statusLabels={{
            active: t("recent.statusActive"),
            handoff: t("recent.statusHandoff"),
            closed: t("recent.statusClosed"),
          }}
          items={recentConversations}
          formatTime={(iso) => format.relativeTime(new Date(iso))}
        />
      )}
    </div>
  )
}
