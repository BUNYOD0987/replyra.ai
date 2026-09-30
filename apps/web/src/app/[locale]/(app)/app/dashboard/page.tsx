import ActivityFeed from "@/components/app/ActivityFeed"
import AttentionCard from "@/components/app/AttentionCard"
import EmptyState from "@/components/app/EmptyState"
import KpiCard from "@/components/app/KpiCard"
import OnboardingChecklist, { OnboardingPreview } from "@/components/app/OnboardingChecklist"
import PageHeader from "@/components/app/PageHeader"
import QuotaBanner from "@/components/app/QuotaBanner"
import RetryButton from "@/components/app/RetryButton"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { getSubscription, getWaitingConversations } from "@/lib/cabinet-data"
import { buildAppPageMetadata } from "@/lib/seo"
import { AlertCircle, BarChart3, Plus, Upload } from "lucide-react"
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("dashboard"))
}

/**
 * Панель: сначала то, что требует действия владельца, потом справка.
 *
 * Слева «Нужно ваше внимание» (кто ждёт человека, на что в базе нет ответа),
 * справа четыре показателя; ниже — что происходило без владельца и быстрые
 * действия. График и таблица диалогов живут в «Аналитике» и «Диалогах»:
 * на панели они отодвигали дела за первый экран.
 */
export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const user = await getUser()
  if (!user) return redirectToLogin(locale)
  const t = await getTranslations("dashboard")
  const tc = await getTranslations("common")
  const format = await getFormatter()
  // Обращение по имени, без фамилии: «Здравствуйте, Азиз Каримов» звучит как
  // письмо из налоговой.
  const firstName = (user.name ?? "").trim().split(/\s+/)[0] ?? ""

  const api = await serverApi()
  // Всё параллельно. Подписка и список диалогов — из кэша рендера: их же
  // берёт меню (layout), второй раз к API не ходим. Диалоги и пробелы нужны
  // «Нужно ваше внимание»; их сбой не должен ронять панель.
  const [{ data, error }, subscription, waitingList, gapsRes, agentsRes] = await Promise.all([
    api.metrics.overview.get(),
    getSubscription(),
    getWaitingConversations(),
    api.knowledge.gaps.get().catch(() => null),
    api.agents.get().catch(() => null),
  ])
  const sub = subscription ?? undefined

  if (error) {
    // Only auth failures go to login; anything else is an API problem.
    // Number() cast: Eden's per-route error union only statically includes
    // codes from the auth macro/validation (401 | 422) here, not the 403
    // NO_WORKSPACE case produced by the API's generic onError handler.
    const status = Number(error.status)
    if (status === 401 || status === 403) {
      return redirectToLogin(locale)
    }
    // Для нового клиента (chats==0) на панели «Загрузка» без объяснения —
    // за finished это выглядит как сломанный продукт: нули вместо воронки.
    // Показываем ту же ошибку, но с призывом попробовать снова — тот же
    // RetryButton, что на finished-дашборде.
    return (
      <div>
        <PageHeader title={t("welcome", { name: firstName })} subtitle={t("subtitle")} />
        {sub && <QuotaBanner locale={locale} quota={sub.messageQuota} usage={sub.usage} />}
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  const { kpis, activity } = data
  // setup появился в API позже веба, а деплоятся они раздельно: Vercel
  // выкатывает фронт сразу после push, API — вручную через deploy.sh. Пока
  // прод-API старый, поля просто нет, и `setup.channels` уронил бы дашборд
  // всем. Нет поля — ведём себя как раньше, без онбординга.
  const setup = (
    data as {
      setup?: { agents: number; knowledge: number; channels: number; tested?: number }
    }
  ).setup
  const agentList = (agentsRes as { data?: { id?: string }[] } | null)?.data
  const firstAgentId = Array.isArray(agentList) ? (agentList[0]?.id ?? null) : null
  // «Спросили свою цену» — любой диалог, в том числе из песочницы. Песочница
  // в «Чаты» больше не входит (это проверки владельца, а не клиенты), поэтому
  // API отдаёт её отдельно — setup.tested. Старый API поля не знает, но у него
  // песочница ещё внутри kpis.chats.
  const tried = kpis.chats > 0 || (setup?.tested ?? 0) > 0
  const setupLeft =
    Boolean(setup) &&
    (setup?.agents === 0 || setup?.knowledge === 0 || !tried || setup?.channels === 0)
  // Пустое рабочее пространство: показывать метрики не по чему, и четыре нуля
  // выглядят как сломанный продукт. Пока не пришёл первый диалог, панель —
  // это инструкция к запуску, а не отчёт.
  const isFresh = Boolean(setup) && kpis.chats === 0 && setup?.channels === 0

  // «Ждёт человека» — диалог передан владельцу, а последнее слово за клиентом.
  // Одного статуса handoff мало: он остаётся и после ответа оператора.
  const waiting = waitingList ?? []
  const gapsData = gapsRes?.data as { gaps?: { query: string; askedCount: number }[] } | undefined
  const gaps = gapsData?.gaps ?? []

  // Суффикс был зашит латинской «s» — в русском и узбекском интерфейсе на
  // плитке стояло «120s». Заодно минуты: две минуты читаются как «2 мин», а
  // не как трёхзначное число секунд, которое надо делить в уме. Числа — через
  // формат языка: String() давал «2.2 с», а в ru и uz разделитель — запятая.
  const num = (n: number) => format.number(n)
  const latency =
    kpis.avgLatencySec == null
      ? { value: "—", unit: undefined }
      : kpis.avgLatencySec < 60
        ? { value: num(kpis.avgLatencySec), unit: t("units.sec") }
        : { value: num(Math.round(kpis.avgLatencySec / 60)), unit: t("units.min") }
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
  const now = new Date()

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="mb-1 lg:mb-3"
        title={t("welcome", { name: firstName })}
        subtitle={isFresh ? t("subtitleFresh") : t("subtitle")}
      />

      {sub && <QuotaBanner locale={locale} quota={sub.messageQuota} usage={sub.usage} />}

      {setup && setupLeft && kpis.chats > 0 && (
        <OnboardingChecklist setup={setup} tried={tried} agentId={firstAgentId} compact />
      )}

      {setup && setupLeft && kpis.chats === 0 && (
        <div
          className={
            setup.knowledge === 0
              ? "grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"
              : undefined
          }
        >
          <OnboardingChecklist setup={setup} tried={tried} agentId={firstAgentId} />
          {/* Пример Barakat — только пока своего прайса нет. С прайсом следующий
              шаг уже ведёт в песочницу, и чужой магазин здесь мешает. */}
          {setup.knowledge === 0 && <OnboardingPreview />}
        </div>
      )}

      {!isFresh && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <AttentionCard waiting={waiting} gaps={gaps} now={now} />
          {/* Подпись описывает, ЧТО за число, а не выдуманную динамику: дельту
              считают только для чатов, у остальных говорить о ней нечего. */}
          <div className="grid grid-cols-2 gap-3">
            <KpiCard
              label={t("stats.chats")}
              value={num(kpis.chats)}
              delta={chatsDelta ?? undefined}
              insight={chatsInsight}
            />
            <KpiCard
              label={t("stats.leads")}
              value={num(kpis.contacts)}
              insight={t("insights.contactsWindow")}
            />
            <KpiCard
              label={t("stats.agents")}
              value={num(kpis.activeAgents)}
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
        </div>
      )}

      {!isFresh && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <ActivityFeed
            title={t("recentActivity")}
            emptyLabel={t("activity.emptyActivity")}
            items={activity}
            formatTime={(iso) => format.relativeTime(new Date(iso), now)}
            render={(a) =>
              a.type === "agentCreated"
                ? t("activity.agentCreated", { name: a.label })
                : a.type === "docUploaded"
                  ? t(a.failed ? "activity.docFailed" : "activity.docUploaded", { name: a.label })
                  : t("activity.conversationStarted", {
                      name: a.label || channelLabels[a.channel ?? ""] || a.channel || "",
                    })
            }
          />
          <section className="flex flex-col gap-2.5 rounded-[20px] border bg-card p-5 sm:px-6">
            <h2 className="pb-1 text-lg font-extrabold tracking-[-0.02em]">{t("quickActions")}</h2>
            {(
              [
                ["/app/knowledge", Upload, t("uploadDoc")],
                ["/app/agents/new", Plus, t("newAgent")],
                ["/app/analytics", BarChart3, t("viewAnalytics")],
              ] as const
            ).map(([href, Icon, label]) => (
              <Button key={href} asChild variant="secondary" className="justify-start">
                <Link href={href}>
                  <Icon className="size-[17px]" aria-hidden />
                  {label}
                </Link>
              </Button>
            ))}
          </section>
        </div>
      )}
    </div>
  )
}
