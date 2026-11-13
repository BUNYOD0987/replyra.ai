import EmptyState from "@/components/app/EmptyState"
import LeadsExportButton from "@/components/app/LeadsExportButton"
import LeadsList from "@/components/app/LeadsList"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { parseLeadFilters } from "@/lib/leads"
import { buildAppPageMetadata } from "@/lib/seo"
import { AlertCircle, Link2, Plug } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

const STAGES = ["new", "contacted", "qualified", "won", "lost"] as const

// Bitrix24 status id prefixes → our Kanban columns. B24 uses ids like
// "NEW", "IN_PROCESS", "PROCESSED", "JUNK", "CONVERTED". Map loosely.
function stageOf(statusId: string): (typeof STAGES)[number] {
  const s = statusId.toUpperCase()
  if (s.startsWith("CONVERTED") || s === "WON") return "won"
  if (s.startsWith("JUNK") || s === "LOSE") return "lost"
  if (s.startsWith("IN_PROCESS")) return "contacted"
  if (s.startsWith("PROCESSED") || s.startsWith("QUALIFIED")) return "qualified"
  return "new"
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("crm"))
}

export default async function CrmPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ source?: string; agent?: string; days?: string; more?: string }>
}) {
  const { locale } = await params
  const query = await searchParams
  const leadFilters = parseLeadFilters(query)
  setRequestLocale(locale)
  const user = await getUser()
  if (!user) return redirectToLogin(locale)
  const t = await getTranslations("crmB")

  // Which CRM, if any, this workspace connected.
  const api = await serverApi()
  const { data: conn, error: connError } = await api.bitrix24.connection.get()
  const { data: amo, error: amoError } = conn
    ? { data: null, error: null }
    : await api.amocrm.connection.get()

  // Не узнали, подключена ли CRM, — так и говорим. Раньше ошибка
  // проглатывалась, и при сбое API владелец читал «CRM не подключена» и шёл
  // подключать заново то, что давно работает.
  const loadError = connError ?? amoError
  if (loadError) {
    const status = Number(loadError.status)
    if (status === 401 || status === 403) return redirectToLogin(locale)
    const tc = await getTranslations("common")
    return (
      <div>
        <PageHeader className="mb-5 lg:mb-6" title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  const leadsByStage: Record<
    string,
    Array<{ id: string; name: string; title: string; phone: string | null; source: string | null }>
  > = {}
  let connected = false
  let crmUnreachable = false

  if (conn) {
    connected = true
    const { data, error: leadsError } = await api.bitrix24.leads.get({ query: { limit: "50" } })
    // Портал недоступен (сменился пароль вебхука, Bitrix лежит, сеть) — API
    // честно отвечает 502, а страница проглатывала ошибку и рисовала пустую
    // воронку. Владелец смотрел на «ноль лидов» и думал, что клиентов нет,
    // хотя лиды создавались и лежали в его же CRM.
    crmUnreachable = Boolean(leadsError)
    const leads =
      (
        data as {
          leads?: Array<{
            id: string
            name: string
            title: string
            phone: string | null
            statusId: string
            source: string | null
          }>
        }
      )?.leads ?? []
    for (const l of leads) {
      const stage = stageOf(l.statusId)
      if (!leadsByStage[stage]) leadsByStage[stage] = []
      leadsByStage[stage].push({
        id: l.id,
        name: l.name,
        title: l.title,
        phone: l.phone,
        source: l.source,
      })
    }
  }

  return (
    <div>
      <PageHeader
        className="mb-5 lg:mb-6"
        title={t("title")}
        subtitle={t("subtitle")}
        // "New lead" was a button with no handler and no endpoint behind it.
        // Leads are created automatically from every channel; a control that
        // does nothing on click is worse than no control.
        //
        // Экспорт же собирается из НАШИХ диалогов, поэтому доступен во всех
        // трёх состояниях страницы — в том числе без подключённой CRM: для
        // бизнеса без CRM файл и ЕСТЬ его CRM.
        action={<LeadsExportButton filters={leadFilters} />}
      />

      {amo ? (
        /* amoCRM keeps its own pipeline stages, and they are the customer's to
           configure — mapping them onto our five fixed columns would invent a
           structure their team does not use. So deals are created here and read
           there, and the page says exactly that instead of claiming no CRM is
           connected. */
        <div className="rounded-[20px] border bg-card p-8 text-center">
          <div className="h-12 w-12 rounded-xl bg-[#2ea3f2]/15 grid place-items-center text-[#2ea3f2] mx-auto mb-4">
            <Link2 className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <h3 className="mb-2 text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("amoConnectedTitle")}
          </h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            {t("amoConnectedDesc")}
          </p>
          <a
            href={`https://${(amo as { subdomain: string }).subdomain}.${(amo as { domain: string }).domain}/leads/pipeline`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          >
            <Link2 className="h-4 w-4" />
            {t("amoOpen")}
          </a>
        </div>
      ) : !connected ? (
        // CRM не подключена — полоса с объяснением и кнопкой, как на макете.
        // Фальшивой воронки под ней нет: лидов без CRM у нас нет, их роль
        // играет выгрузка CSV в шапке.
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[20px] border bg-card px-5 py-4 sm:px-6">
          <Plug className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <p className="min-w-0 flex-1 basis-72 text-[15px] leading-normal text-foreground/80">
            <strong className="font-bold text-foreground">{t("notConnectedTitle")}.</strong>{" "}
            {t("notConnectedDesc")}
          </p>
          <Link
            href="/app/integrations"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border-[1.5px] border-input bg-card px-5 text-[15px] font-semibold text-foreground transition-colors hover:border-foreground/40"
          >
            {t("connect")}
          </Link>
        </div>
      ) : (
        <>
          {crmUnreachable && (
            <p
              role="alert"
              className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              {t("unreachable")}
            </p>
          )}
          {/* No demo badge here: this branch renders leads fetched live from
              the customer's own Bitrix24 portal. Labelling real CRM data as
              "sample data" told the one page with genuine records not to be
              trusted. */}
          {/* Kanban */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {STAGES.map((stage) => {
              const leads = leadsByStage[stage] ?? []
              return (
                <div key={stage} className="rounded-[20px] bg-secondary/70 p-3">
                  <div className="flex items-baseline justify-between px-1 pt-1 pb-3">
                    <span className="text-sm font-bold text-foreground">
                      {t(`stages.${stage}`)}
                    </span>
                    <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
                      {leads.length}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {leads.map((l) => (
                      <div key={l.id} className="rounded-2xl border bg-card p-3.5">
                        <div className="text-[15px] font-bold text-foreground">
                          {l.name || l.title}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] text-muted-foreground">
                            {l.source ?? l.title}
                          </span>
                          {l.phone && <span className="text-xs text-link">{l.phone}</span>}
                        </div>
                      </div>
                    ))}
                    {leads.length === 0 && (
                      <div className="py-4 text-center text-sm text-muted-foreground/60">—</div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Свои лиды — под блоком CRM и независимо от него: они есть у каждого
          кабинета, подключена внешняя CRM или нет. */}
      <LeadsList filters={leadFilters} more={query.more} />
    </div>
  )
}
