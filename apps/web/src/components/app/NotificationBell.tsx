"use client"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Link, usePathname } from "@/i18n/routing"
import { api } from "@/lib/api"
import { ATTENTION_POLL_MS, agoParts, attentionIsStale, bellBadge } from "@/lib/attention"
import { cn } from "@/lib/utils"
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Gauge,
  Hand,
  Lightbulb,
  ShoppingBag,
  Warehouse,
} from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useCallback, useEffect, useRef, useState } from "react"

type Attention = {
  waiting: { count: number; items: { id: string; name: string | null; at: string | Date }[] }
  orders: {
    count: number
    items: { id: string; customer: string | null; items: string; at: string | Date }[]
  }
  stock: { state: "failing" | "broken"; provider: "billz" | "moysklad" | "onec" } | null
  knowledgeFailed: number
  gaps: number
  quota: { used: number; quota: number; percent: number } | null
  urgent: number
}

/** Строка раздела: значок, заголовок с числом и до трёх подробностей. */
function Row({
  href,
  Icon,
  tone = "plain",
  title,
  lines = [],
}: {
  href: string
  Icon: typeof Bell
  tone?: "plain" | "bad" | "muted"
  title: string
  lines?: { key: string; text: string; meta?: string }[]
}) {
  return (
    <DropdownMenuItem asChild className="items-start gap-3 rounded-xl px-3 py-2.5">
      <Link href={href}>
        <Icon
          aria-hidden
          className={cn(
            "mt-0.5 size-[18px] shrink-0",
            tone === "bad" ? "text-destructive" : "text-muted-foreground",
          )}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span
            className={cn(
              "text-[15px] leading-snug font-bold",
              tone === "muted" ? "font-semibold text-foreground/75" : "text-foreground",
            )}
          >
            {title}
          </span>
          {lines.map((l) => (
            <span
              key={l.key}
              className="flex items-baseline gap-2 text-[13px] text-muted-foreground"
            >
              <span className="min-w-0 flex-1 truncate">{l.text}</span>
              {l.meta && <span className="shrink-0 font-mono text-xs tabular-nums">{l.meta}</span>}
            </span>
          ))}
        </span>
      </Link>
    </DropdownMenuItem>
  )
}

/**
 * Колокольчик: что сейчас требует владельца — на любой странице кабинета.
 *
 * Раньше об этом говорила только карточка «Нужно ваше внимание» на панели и
 * бейдж у «Диалогов»: открыв «Аналитику» или «Базу знаний», владелец не видел
 * ни нового заказа, ни того, что склад перестал отвечать агенту.
 *
 * Это сводка состояния, а не лента событий: пункт висит, пока дело не сделано,
 * и исчезает сам. Отметок «прочитано» нет — их и нечем было бы ставить.
 * Спрашиваем API раз в минуту, пока вкладка видна, при переходах между
 * страницами и при открытии списка (но не чаще раза в десять секунд).
 */
export default function NotificationBell() {
  const t = useTranslations("topbar.bell")
  const format = useFormatter()
  const pathname = usePathname()
  const [data, setData] = useState<Attention | null>(null)
  const [failed, setFailed] = useState(false)
  const lastAt = useRef(0)

  const load = useCallback(async (force = false) => {
    if (!force && !attentionIsStale(lastAt.current, Date.now())) return
    lastAt.current = Date.now()
    try {
      const { data: body, error } = await api.attention.get()
      if (error || !body || !("urgent" in body)) {
        setFailed(true)
        return
      }
      setData(body)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname — повод перепроверить
  useEffect(() => {
    void load()
  }, [pathname, load])

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) void load()
    }
    const timer = setInterval(tick, ATTENTION_POLL_MS)
    // Вернулись на вкладку — не ждать минуту: за это время могли написать.
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [load])

  const badge = bellBadge(data?.urgent ?? 0)
  const now = new Date()
  const ago = (at: string | Date) => {
    const { unit, n } = agoParts(at, now)
    return t(`ago.${unit}`, { n })
  }
  const calm =
    data !== null &&
    data.urgent === 0 &&
    data.gaps === 0 &&
    data.waiting.count === 0 &&
    data.orders.count === 0

  return (
    <DropdownMenu onOpenChange={(open) => open && void load()}>
      <DropdownMenuTrigger
        aria-label={badge ? t("labelCount", { n: data?.urgent ?? 0 }) : t("label")}
        title={t("label")}
        className="relative grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground/75 transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Bell className="size-[18px]" aria-hidden />
        {badge && (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 font-mono text-[11px] leading-none font-bold text-destructive-foreground tabular-nums"
          >
            {badge}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-[min(32rem,75dvh)] w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto p-1.5"
      >
        <DropdownMenuLabel className="px-3 pt-2 pb-1.5 text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {t("title")}
        </DropdownMenuLabel>

        {data === null && (
          <p className="px-3 py-4 text-sm text-muted-foreground">
            {failed ? t("loadError") : t("loading")}
          </p>
        )}
        {calm && (
          <p className="px-3 py-4 text-[15px] leading-normal text-foreground/75">{t("calm")}</p>
        )}

        {data && data.waiting.count > 0 && (
          <Row
            href={
              data.waiting.count === 1
                ? `/app/conversations?open=${data.waiting.items[0]?.id ?? ""}`
                : "/app/conversations"
            }
            Icon={Hand}
            tone="bad"
            title={t("waiting", { n: data.waiting.count })}
            lines={data.waiting.items.map((c) => ({
              key: c.id,
              text: c.name ?? t("noName"),
              meta: ago(c.at),
            }))}
          />
        )}
        {data && data.orders.count > 0 && (
          <Row
            href="/app/orders"
            Icon={ShoppingBag}
            title={t("orders", { n: data.orders.count })}
            lines={data.orders.items.map((o) => ({
              key: o.id,
              text: o.customer ? `${o.customer} — ${o.items}` : o.items,
              meta: ago(o.at),
            }))}
          />
        )}
        {data?.stock && (
          <Row
            href="/app/warehouse"
            Icon={Warehouse}
            tone="bad"
            title={t(data.stock.state === "broken" ? "stockBroken" : "stockFailing", {
              provider: t(`providers.${data.stock.provider}`),
            })}
            lines={[{ key: "hint", text: t("stockHint") }]}
          />
        )}
        {data && data.knowledgeFailed > 0 && (
          <Row
            href="/app/knowledge"
            Icon={AlertTriangle}
            tone="bad"
            title={t("knowledgeFailed", { n: data.knowledgeFailed })}
            lines={[{ key: "hint", text: t("knowledgeFailedHint") }]}
          />
        )}
        {data?.quota && (
          <Row
            href="/app/billing"
            Icon={Gauge}
            tone={data.quota.percent >= 100 ? "bad" : "plain"}
            title={t(data.quota.percent >= 100 ? "quotaOver" : "quotaLow", {
              percent: data.quota.percent,
            })}
            lines={[
              {
                key: "hint",
                text: t("quotaHint", {
                  used: format.number(data.quota.used),
                  quota: format.number(data.quota.quota),
                }),
              },
            ]}
          />
        )}
        {data && data.gaps > 0 && (
          <>
            {data.urgent > 0 && <DropdownMenuSeparator />}
            <Row
              href="/app/knowledge"
              Icon={data.urgent > 0 ? Lightbulb : BookOpen}
              tone="muted"
              title={t("gaps", { n: data.gaps })}
              lines={[{ key: "hint", text: t("gapsHint") }]}
            />
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
