import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import {
  LEADS_MAX,
  LEAD_CHANNELS,
  LEAD_PERIODS,
  type LeadFilters,
  leadsHref,
  leadsLimit,
} from "@/lib/leads"
import { cn } from "@/lib/utils"
import { getFormatter, getTranslations } from "next-intl/server"

const SELECT =
  "h-11 w-full min-w-0 rounded-[14px] border border-input bg-card px-3.5 text-[15px] text-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25"

/**
 * Лиды: все, кто писал агентам, с фильтрами по источнику, агенту и периоду.
 *
 * До этого на странице CRM своих лидов не было вовсе: без подключённого
 * Bitrix24 она показывала одну полоску «CRM не подключена», а список клиентов
 * существовал только в виде CSV. Теперь его видно здесь же, и выгрузка
 * скачивает ровно то, что отфильтровано.
 *
 * Фильтры — обычная GET-форма: работает без скриптов, а отфильтрованным
 * списком можно поделиться ссылкой.
 */
export default async function LeadsList({
  filters,
  more,
}: {
  filters: LeadFilters
  more?: string
}) {
  const t = await getTranslations("crmB.leads")
  const td = await getTranslations("dashboard")
  const format = await getFormatter()
  const api = await serverApi()
  const limit = leadsLimit(more)

  const [leadsRes, agentsRes] = await Promise.all([
    api.conversations.leads.get({ query: { ...filters, limit: String(limit) } }).catch(() => null),
    api.agents.get().catch(() => null),
  ])
  const data = leadsRes?.data && "items" in leadsRes.data ? leadsRes.data : null
  const agents = Array.isArray(agentsRes?.data)
    ? (agentsRes.data as { id: string; name: string }[])
    : []
  const filtered = Boolean(filters.channel || filters.agentId || filters.days)
  const statusLabel = (c: { status: string; closed?: boolean }) =>
    c.closed
      ? td("recent.statusClosed")
      : c.status === "handoff"
        ? td("recent.statusHandoff")
        : td("recent.statusActive")
  const page = Math.max(0, Math.floor(Number(more) || 0))

  return (
    <section
      id="leads"
      className="mt-6 flex scroll-mt-24 flex-col gap-4 rounded-[20px] border bg-card p-5 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("title")}</h2>
        <p className="text-[15px] leading-normal text-foreground/75">{t("desc")}</p>
      </div>

      <form
        method="get"
        action="#leads"
        className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
      >
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-foreground/80">{t("filterSource")}</span>
          <select name="source" defaultValue={filters.channel ?? ""} className={SELECT}>
            <option value="">{t("allSources")}</option>
            {LEAD_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {td(`channels.${c}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-foreground/80">{t("filterAgent")}</span>
          <select name="agent" defaultValue={filters.agentId ?? ""} className={SELECT}>
            <option value="">{t("allAgents")}</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-foreground/80">{t("filterPeriod")}</span>
          <select name="days" defaultValue={filters.days ?? ""} className={SELECT}>
            <option value="">{t("allTime")}</option>
            {LEAD_PERIODS.map((d) => (
              <option key={d} value={d}>
                {t(`d${d}`)}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <Button type="submit" variant="outline" className="flex-1 sm:flex-none">
            {t("apply")}
          </Button>
          {filtered && (
            <Button asChild variant="ghost">
              <Link href={leadsHref({})}>{t("reset")}</Link>
            </Button>
          )}
        </div>
      </form>

      {data === null ? (
        <p role="alert" className="text-[15px] text-destructive">
          {t("loadError")}
        </p>
      ) : data.total === 0 ? (
        <p className="py-2 text-[15px] leading-normal text-foreground/75">
          {filtered ? t("emptyFiltered") : t("empty")}
        </p>
      ) : (
        <>
          <p className="font-mono text-[13px] text-muted-foreground tabular-nums">
            {t("found", { n: data.total })}
          </p>
          <ul className="-mx-2">
            {data.items.map((c) => (
              <li key={c.id} className="border-t first:border-t-0">
                <Link
                  href={`/app/conversations?open=${c.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 rounded-xl px-2 py-3 transition-colors hover:bg-foreground/[0.04] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                >
                  <span className="truncate text-[15px] font-bold text-foreground">
                    {c.contactName ?? t("noName")}
                  </span>
                  <span className="justify-self-end text-[13px] whitespace-nowrap text-muted-foreground md:order-last">
                    {format.dateTime(new Date(c.startedAt), { day: "numeric", month: "short" })}
                  </span>
                  <span className="truncate text-[13px] text-foreground/75">
                    {td(`channels.${c.channel}` as "channels.telegram")} · {c.agentName}
                  </span>
                  <span
                    className={cn(
                      "justify-self-end text-[13px] whitespace-nowrap md:justify-self-start",
                      c.closed ? "text-muted-foreground" : "text-foreground/75",
                    )}
                  >
                    {statusLabel(c)} · {t("messages", { n: c.messageCount })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {data.total > data.items.length &&
            (limit < LEADS_MAX ? (
              <Button asChild variant="outline" className="self-start">
                <Link href={leadsHref(filters, page + 1)}>{t("more")}</Link>
              </Button>
            ) : (
              <p className="text-[13px] leading-normal text-muted-foreground">
                {t("capNote", { n: LEADS_MAX })}
              </p>
            ))}
        </>
      )}
    </section>
  )
}
