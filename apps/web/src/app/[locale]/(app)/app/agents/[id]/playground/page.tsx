import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import Playground from "@/components/app/Playground"
import RetryButton from "@/components/app/RetryButton"
import SetupSteps from "@/components/app/SetupSteps"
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
  return buildAppPageMetadata(t("promptStudio"))
}

export default async function PlaygroundPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>
  searchParams: Promise<{ ask?: string; from?: string }>
}) {
  const { locale, id } = await params
  const { ask, from } = await searchParams
  const wizard = from === "onboarding"
  setRequestLocale(locale)
  const t = await getTranslations("promptStudio")
  const ta = await getTranslations("agents")

  const user = await getUser()
  if (!user) return redirectToLogin(locale)

  const { data: agent, error } = await getAgentById(id)
  if (error) {
    // Как в редакторе агента: 404 — агента нет, нет сессии — на вход,
    // остальное — сбой API, а не «Такой страницы нет».
    const status = Number(error.status)
    if (status === 404) notFound()
    if (status === 401 || status === 403) return redirectToLogin(locale)
    const tc = await getTranslations("common")
    return (
      <div className="max-w-3xl">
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
    // На телефоне песочница занимает экран между шапкой и нижней панелью:
    // 100dvh минус шапка (4rem), отступы main сверху (1.5rem) и снизу (2rem
    // над панелью) и сама панель (--app-bottom-nav из AppShell) — страница
    // кончается ровно на краю экрана. Раньше у чата была фиксированная
    // высота 640px, и на 390×844 поле ввода с кнопкой уходили под панель —
    // нажатие на «Отправить» открывало меню «Ещё». min-h, а не h: если
    // заголовок перенёсся, страница удлиняется, а не наезжает на панель.
    // На планшете и шире панели нет — там прежняя высота.
    <div className="flex max-w-3xl min-h-[calc(100dvh_-_7.5rem_-_var(--app-bottom-nav))] flex-col md:block md:min-h-0">
      {/* Горизонтальный телефон (~360px в высоту) — после шапки и панели
          остаётся ~230px: ссылка «назад» и подзаголовок прячутся, заголовок
          ужимается, иначе поле ввода не попадает на первый экран. */}
      {/* Мастер запуска: полоска шагов над песочницей. На низком экране
          (телефон боком) прячется вместе со ссылкой «назад» — иначе поле ввода
          не попадает на первый экран. */}
      {wizard && (
        <div className="[@media(max-height:500px)]:hidden">
          <SetupSteps current="test" />
        </div>
      )}
      <Link
        href="/app/agents"
        className="mb-6 inline-flex items-center gap-1.5 self-start text-sm text-muted-foreground transition-colors hover:text-foreground [@media(max-height:500px)]:hidden"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {ta("title")}
      </Link>

      <PageHeader
        title={t("title")}
        subtitle={`${agent.name} — ${t("test")}`}
        className="[@media(max-height:500px)]:mb-3 [@media(max-height:500px)]:[&_h1]:text-xl [@media(max-height:500px)]:[&_p]:hidden"
      />
      <Playground
        agentId={agent.id}
        agentName={agent.name}
        askOnOpen={ask === "1"}
        wizard={wizard}
      />
    </div>
  )
}
