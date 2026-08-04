import LeadsExportButton from "@/components/app/LeadsExportButton"
import PageHeader from "@/components/app/PageHeader"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { getUser } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { Link2 } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { redirect } from "next/navigation"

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
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const user = await getUser()
  if (!user) redirect(`/${locale}/login`)
  const t = await getTranslations("crmB")

  // Which CRM, if any, this workspace connected.
  const api = await serverApi()
  const { data: conn } = await api.bitrix24.connection.get()
  const { data: amo } = conn ? { data: null } : await api.amocrm.connection.get()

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
        title={t("title")}
        subtitle={t("subtitle")}
        // "New lead" was a button with no handler and no endpoint behind it.
        // Leads are created automatically from every channel; a control that
        // does nothing on click is worse than no control.
        //
        // Экспорт же собирается из НАШИХ диалогов, поэтому доступен во всех
        // трёх состояниях страницы — в том числе без подключённой CRM: для
        // бизнеса без CRM файл и ЕСТЬ его CRM.
        action={<LeadsExportButton />}
      />

      {amo ? (
        /* amoCRM keeps its own pipeline stages, and they are the customer's to
           configure — mapping them onto our five fixed columns would invent a
           structure their team does not use. So deals are created here and read
           there, and the page says exactly that instead of claiming no CRM is
           connected. */
        <div className="rounded-2xl border bg-card shadow-xs p-8 text-center">
          <div className="h-12 w-12 rounded-xl bg-[#2ea3f2]/15 grid place-items-center text-[#2ea3f2] mx-auto mb-4">
            <Link2 className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <h3 className="font-semibold text-foreground mb-2">{t("amoConnectedTitle")}</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            {t("amoConnectedDesc")}
          </p>
          <a
            href={`https://${(amo as { subdomain: string }).subdomain}.${(amo as { domain: string }).domain}/leads/pipeline`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Link2 className="h-4 w-4" />
            {t("amoOpen")}
          </a>
        </div>
      ) : !connected ? (
        // No CRM connection — prompt to connect.
        <div className="rounded-2xl border bg-card shadow-xs p-8 text-center">
          <div className="h-12 w-12 rounded-xl bg-[#2fc7f7]/15 grid place-items-center text-[#2fc7f7] mx-auto mb-4">
            <Link2 className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <h3 className="font-semibold text-foreground mb-2">{t("notConnectedTitle")}</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            {t("notConnectedDesc")}
          </p>
          <Link
            href="/app/integrations"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Link2 className="h-4 w-4" />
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
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {STAGES.map((stage) => {
              const leads = leadsByStage[stage] ?? []
              return (
                <div key={stage} className="rounded-2xl border bg-card shadow-xs p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold text-foreground/80">
                      {t(`stages.${stage}`)}
                    </span>
                    <span className="text-[10px] text-muted-foreground bg-accent rounded-full px-2 py-0.5">
                      {leads.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {leads.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-lg border border-border bg-accent/50 p-3 hover:border-primary/30 transition-colors cursor-pointer"
                      >
                        <div className="text-sm font-medium text-foreground">
                          {l.name || l.title}
                        </div>
                        <div className="flex items-center justify-between mt-1.5">
                          <span className="text-[11px] text-muted-foreground">
                            {l.source ?? l.title}
                          </span>
                          {l.phone && <span className="text-[11px] text-primary">{l.phone}</span>}
                        </div>
                      </div>
                    ))}
                    {leads.length === 0 && (
                      <div className="text-center text-xs text-muted-foreground/50 py-4">—</div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
