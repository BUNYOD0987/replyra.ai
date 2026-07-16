import DemoBadge from "@/components/app/DemoBadge"
import PageHeader from "@/components/app/PageHeader"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { getUser } from "@/lib/auth-server"
import { Link2, Plus } from "lucide-react"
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

  // Check if a Bitrix24 connection exists.
  const api = await serverApi()
  const { data: conn } = await api.bitrix24.connection.get()

  const leadsByStage: Record<
    string,
    Array<{ id: string; name: string; title: string; phone: string | null; source: string | null }>
  > = {}
  let connected = false

  if (conn) {
    connected = true
    const { data } = await api.bitrix24.leads.get({ query: { limit: "50" } })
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
        action={
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            <Plus className="h-4 w-4" />
            {t("newLead")}
          </button>
        }
      />

      {!connected ? (
        // No B24 connection — prompt to connect.
        <div className="rounded-2xl border bg-card shadow-xs p-8 text-center">
          <div className="h-12 w-12 rounded-xl bg-[#2fc7f7]/15 grid place-items-center text-[#2fc7f7] mx-auto mb-4">
            <Link2 className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <h3 className="font-semibold text-foreground mb-2">Bitrix24 CRM ulanmagan</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            Mijozlar avtomatik CRM ga qo'shilishi uchun Bitrix24 webhook URL ni ulang. Har bir yangi
            suhbat lider sifatida yaratiladi.
          </p>
          <Link
            href="/app/integrations"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Link2 className="h-4 w-4" />
            Bitrix24 ulash
          </Link>
        </div>
      ) : (
        <>
          <DemoBadge />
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
