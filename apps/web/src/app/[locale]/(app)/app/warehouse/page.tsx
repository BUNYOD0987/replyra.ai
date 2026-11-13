import BillzConnect from "@/components/app/BillzConnect"
import EmptyState from "@/components/app/EmptyState"
import KpiCard from "@/components/app/KpiCard"
import MoyskladConnect from "@/components/app/MoyskladConnect"
import OnecConnect from "@/components/app/OnecConnect"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { redirectToLogin } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { dayLabel } from "@/lib/trend"
import { cn } from "@/lib/utils"
import { LOW_STOCK_MAX, STOCK_WINDOWS, errorKey, foundPercent, parseWindow } from "@/lib/warehouse"
import { AlertCircle, AlertTriangle, CheckCircle2, CircleDashed, PlugZap } from "lucide-react"
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("warehouse"))
}

/** Карточка-список: заголовок, пояснение и строки или пустое состояние. */
function ListCard({
  title,
  desc,
  empty,
  children,
  className,
}: {
  title: string
  desc?: string
  empty: string
  /** null — показать пустое состояние. */
  children: React.ReactNode[] | null
  className?: string
}) {
  return (
    <section className={cn("flex flex-col rounded-[20px] border bg-card p-5 sm:px-6", className)}>
      <h2 className="text-lg font-extrabold tracking-[-0.02em]">{title}</h2>
      {desc && <p className="pt-1 text-[13px] leading-snug text-muted-foreground">{desc}</p>}
      {children && children.length > 0 ? (
        <ul className="pt-2">{children}</ul>
      ) : (
        <p className="pt-3 text-[15px] leading-normal text-foreground/70">{empty}</p>
      )}
    </section>
  )
}

/** Строка списка: название слева, числа справа моноширинным. */
function Row({
  name,
  meta,
  value,
  tone,
}: {
  name: string
  meta?: string
  value: string
  tone?: "bad" | "warn"
}) {
  return (
    <li className="flex items-baseline gap-3 border-t py-3 first:border-t-0">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold text-foreground" title={name}>
          {name}
        </span>
        {meta && <span className="truncate text-[13px] text-muted-foreground">{meta}</span>}
      </div>
      <span
        className={cn(
          "shrink-0 font-mono text-[13px] tabular-nums",
          tone === "bad"
            ? "text-destructive"
            : tone === "warn"
              ? "text-warning"
              : "text-foreground/75",
        )}
      >
        {value}
      </span>
    </li>
  )
}

/**
 * «Склад»: отвечает ли складская система и что о товарах спрашивают клиенты.
 *
 * Раньше BILLZ, МойСклад и 1С были тремя карточками в конце «Интеграций»:
 * подключил — и дальше тишина. Отозванный ключ был заметен только по тому,
 * что агент стал отвечать «уточню у коллеги». Здесь подключение стоит рядом
 * со своим результатом: плашка состояния, спрос и то, чего не хватает.
 *
 * Все цифры — из журнала проверок, которые агент делает в разговорах. Это не
 * выгрузка всего каталога: «заканчивается» знает только о товарах, которые
 * кто-то спросил, и страница говорит об этом прямо.
 */
export default async function WarehousePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ days?: string }>
}) {
  const { locale } = await params
  const days = parseWindow((await searchParams).days)
  setRequestLocale(locale)
  const t = await getTranslations("warehouseB")
  const tc = await getTranslations("common")
  const ta = await getTranslations("analyticsB")
  const format = await getFormatter()

  const { data, error } = await (await serverApi()).stock.overview.get({
    query: { days: String(days) },
  })

  const periodSwitch = (
    <nav aria-label={t("period.label")} className="flex rounded-full border bg-card p-1">
      {STOCK_WINDOWS.map((d) => (
        <Link
          key={d}
          href={d === 30 ? "/app/warehouse" : `/app/warehouse?days=${d}`}
          aria-current={d === days ? "page" : undefined}
          className={cn(
            "inline-flex h-9 items-center rounded-full px-3.5 text-sm font-semibold transition-colors",
            d === days
              ? "bg-primary text-primary-foreground"
              : "text-foreground/70 hover:text-foreground",
          )}
        >
          {t(`period.d${d}`)}
        </Link>
      ))}
    </nav>
  )

  const connectCards = (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("connect.title")}</h2>
        <p className="text-[15px] leading-normal text-foreground/75">{t("connect.desc")}</p>
      </div>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <BillzConnect />
        <MoyskladConnect />
        <OnecConnect />
      </div>
    </section>
  )

  if (error || !data) {
    const status = Number(error?.status)
    if (status === 401 || status === 403) return redirectToLogin(locale)
    // Сводка не загрузилась — подключение всё равно должно быть доступно:
    // карточки сами ходят в API и от сводки не зависят.
    return (
      <div className="flex flex-col gap-5">
        <PageHeader className="mb-1 lg:mb-3" title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
        {connectCards}
      </div>
    )
  }

  const { health, totals } = data
  const now = new Date()
  const num = (n: number) => format.number(n, { maximumFractionDigits: 2 })
  // Время приходит от клиента API уже объектом Date, хотя по типам это строка.
  const ago = (at: string | Date | null) => (at ? format.relativeTime(new Date(at), now) : "")
  const money = (price: number | null, currency: string | null) =>
    price === null ? null : currency ? `${num(price)} ${currency}` : num(price)

  // Плашку подписываем той системой, через которую агент реально ходит:
  // первой активной, а если активных нет — первой подключённой.
  const lead = data.connections.find((c) => c.status === "active") ?? data.connections[0]
  const provider = lead ? t(`providers.${lead.provider}`) : ""
  const brokenReason = t(`errors.${errorKey(lead?.lastError)}`)
  const failingReason = t(`errors.${errorKey(health.lastErrorCode)}`)

  const banner = {
    ok: {
      Icon: CheckCircle2,
      tone: "good",
      title: t("health.ok", { provider }),
      desc: t("health.okDesc", {
        when: ago(health.lastOkAt),
        checks: num(health.checks24h),
        errors: num(health.errors24h),
      }),
    },
    idle: {
      Icon: CircleDashed,
      tone: "neutral",
      title: t("health.idle", { provider }),
      desc: t("health.idleDesc"),
    },
    failing: {
      Icon: AlertTriangle,
      tone: "warn",
      title: t("health.failing"),
      desc: health.lastOkAt
        ? t("health.failingDesc", { reason: failingReason, when: ago(health.lastOkAt) })
        : t("health.failingNever", { reason: failingReason }),
    },
    broken: {
      Icon: AlertCircle,
      tone: "bad",
      title: t("health.broken", { provider }),
      desc: t("health.brokenDesc", { reason: brokenReason }),
    },
    disconnected: {
      Icon: PlugZap,
      tone: "neutral",
      title: t("health.disconnected"),
      desc: t("health.disconnectedDesc"),
    },
  }[health.state]

  const connected = health.state !== "disconnected"
  const maxChecks = Math.max(1, ...data.trend.map((d) => d.checks))
  // Подпись дня — тем же помощником, что и на «Аналитике»: клиент API
  // превращает строку дня в объект Date (полночь UTC), и собранная руками
  // дата из такой «строки» получалась недействительной — страница падала.
  const months = ta("monthsShort").split(",")
  const dayText = (day: string | Date | undefined) =>
    day === undefined
      ? ""
      : dayLabel(day, (parts) =>
          ta("dayMonth", { day: parts.day, month: months[parts.month] ?? "" }),
        )
  const percent = foundPercent(totals.found, totals.checks)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="mb-1 lg:mb-3"
        title={t("title")}
        subtitle={t("subtitle")}
        action={connected ? periodSwitch : undefined}
      />

      <section
        // Сбой — это то, о чём надо сказать вслух; обычное состояние — нет.
        role={banner.tone === "bad" || banner.tone === "warn" ? "alert" : undefined}
        className={cn(
          "flex items-start gap-3.5 rounded-[20px] border px-5 py-4",
          banner.tone === "good" && "border-transparent bg-online-soft",
          banner.tone === "neutral" && "bg-card",
          banner.tone === "warn" && "border-warning/40 bg-warning/[0.08]",
          banner.tone === "bad" && "border-destructive/35 bg-destructive/[0.06]",
        )}
      >
        <banner.Icon
          aria-hidden
          className={cn(
            "mt-0.5 size-5 shrink-0",
            banner.tone === "good" && "text-link",
            banner.tone === "neutral" && "text-muted-foreground",
            banner.tone === "warn" && "text-warning",
            banner.tone === "bad" && "text-destructive",
          )}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-[17px] font-extrabold tracking-[-0.01em]">{banner.title}</h2>
          <p className="text-[15px] leading-normal text-foreground/80">{banner.desc}</p>
        </div>
      </section>

      {/* Без подключения цифр нет и не будет — сразу к карточкам. */}
      {!connected && connectCards}

      {connected && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <KpiCard
              label={t("stats.checks")}
              value={num(totals.checks)}
              insight={
                totals.avgMs === null
                  ? t("stats.checksHint")
                  : t("stats.checksHintMs", {
                      sec: format.number(totals.avgMs / 1000, { maximumFractionDigits: 1 }),
                    })
              }
            />
            <KpiCard
              label={t("stats.found")}
              value={num(totals.found)}
              insight={percent === null ? t("stats.nothing") : t("stats.foundHint", { percent })}
            />
            <KpiCard
              label={t("stats.outOfStock")}
              value={num(totals.outOfStock)}
              insight={t("stats.outOfStockHint")}
            />
            <KpiCard
              label={t("stats.notFound")}
              value={num(totals.notFound)}
              insight={t("stats.notFoundHint")}
            />
            {/* Пятая плитка в сетке из двух колонок осталась бы одна в ряду —
                на телефоне она во всю ширину. */}
            <div className="col-span-2 lg:col-span-1">
              <KpiCard
                label={t("stats.errors")}
                value={num(totals.errors)}
                insight={t("stats.errorsHint")}
              />
            </div>
          </div>

          <section className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("trend.title")}</h2>
              {totals.checks > 0 && (
                <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
                  {t("trend.max", { n: num(maxChecks) })}
                </span>
              )}
            </div>
            {totals.checks === 0 ? (
              <p className="text-[15px] leading-normal text-foreground/70">{t("trend.empty")}</p>
            ) : (
              <>
                {/* Столбики — картинка для глаз; то же самое словами — для
                    скринридера, а точные числа дня — в подсказке столбика. */}
                <p className="sr-only">
                  {t("trend.summary", { checks: num(totals.checks), errors: num(totals.errors) })}
                </p>
                <div aria-hidden className="flex h-28 items-end gap-px sm:gap-0.5">
                  {data.trend.map((d) => (
                    <div
                      key={String(d.day)}
                      title={t("trend.bar", {
                        day: dayText(d.day),
                        checks: num(d.checks),
                        errors: num(d.errors),
                      })}
                      className="flex h-full min-w-0 flex-1 flex-col justify-end"
                    >
                      {d.checks === 0 ? (
                        <div className="h-px rounded-full bg-border" />
                      ) : (
                        <div
                          className="flex min-h-1 flex-col overflow-hidden rounded-t-[3px]"
                          style={{ height: `${(d.checks / maxChecks) * 100}%` }}
                        >
                          {d.errors > 0 && (
                            <div
                              className="min-h-0.5 bg-destructive"
                              style={{ flexGrow: d.errors }}
                            />
                          )}
                          {d.checks > d.errors && (
                            <div className="bg-link" style={{ flexGrow: d.checks - d.errors }} />
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
                  <span>{dayText(data.trend[0]?.day)}</span>
                  <span>{dayText(data.trend[data.trend.length - 1]?.day)}</span>
                </div>
              </>
            )}
          </section>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            <ListCard title={t("out.title")} desc={t("out.desc")} empty={t("out.empty")}>
              {data.outOfStock.map((p) => (
                <Row
                  key={p.name}
                  name={p.name}
                  meta={ago(p.lastAt)}
                  value={t("times", { n: p.checks })}
                  tone="bad"
                />
              ))}
            </ListCard>
            <ListCard
              title={t("low.title")}
              desc={t("low.desc", { max: LOW_STOCK_MAX })}
              empty={t("low.empty")}
            >
              {data.lowStock.map((p) => (
                <Row
                  key={p.name}
                  name={p.name}
                  meta={ago(p.lastAt)}
                  value={t("low.left", { n: num(p.stock) })}
                  tone="warn"
                />
              ))}
            </ListCard>
            <ListCard title={t("top.title")} empty={t("top.empty")}>
              {data.topProducts.map((p) => (
                <Row
                  key={p.name}
                  name={p.name}
                  meta={[
                    p.stock === null ? t("top.stockUnknown") : t("top.stock", { n: num(p.stock) }),
                    money(p.price, p.currency),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  value={t("times", { n: p.checks })}
                />
              ))}
            </ListCard>
            <ListCard
              title={t("missing.title")}
              desc={t("missing.desc")}
              empty={t("missing.empty")}
            >
              {data.notFound.map((q) => (
                <Row
                  key={q.query}
                  name={q.query}
                  meta={ago(q.lastAt)}
                  value={t("times", { n: q.checks })}
                />
              ))}
            </ListCard>
          </div>

          <ListCard title={t("recent.title")} empty={t("recent.empty")}>
            {data.recent.map((r) => {
              const failed = r.outcome === "error"
              const status = failed
                ? t("recent.error")
                : r.outcome === "not_found"
                  ? t("recent.notFound")
                  : r.availability === "out"
                    ? t("recent.outOfStock")
                    : t("recent.found")
              const detail = failed
                ? t(`errors.${errorKey(r.errorCode)}`)
                : [
                    r.name,
                    r.outcome === "found" && r.stock !== null
                      ? t("top.stock", { n: num(r.stock) })
                      : null,
                    money(r.price, r.currency),
                  ]
                    .filter(Boolean)
                    .join(" · ")
              return (
                <Row
                  key={`${new Date(r.at).getTime()}-${r.query}`}
                  name={r.query}
                  meta={[ago(r.at), r.sandbox ? t("recent.sandbox") : null, detail]
                    .filter(Boolean)
                    .join(" · ")}
                  value={status}
                  tone={failed ? "bad" : r.availability === "out" ? "warn" : undefined}
                />
              )
            })}
          </ListCard>

          {connectCards}
        </>
      )}
    </div>
  )
}
