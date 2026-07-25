"use client"

import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Sub = { plan: string; messageQuota: number; usage: number }

/**
 * Тариф и остаток сообщений в сайдбаре.
 *
 * Раньше это было видно только на странице «Оплаты», хотя цифра решает
 * судьбу продукта: когда сообщения кончаются, агент перестаёт отвечать
 * клиентам. Владелец узнавал об этом от самих клиентов.
 *
 * Специально без прогресс-бара «сколько потрачено»: важен ОСТАТОК, а не доля.
 * Полоса краснеет к концу, потому что к концу и надо реагировать.
 */
export default function SidebarQuota() {
  const t = useTranslations("app")
  const [sub, setSub] = useState<Sub | null>(null)

  useEffect(() => {
    let alive = true
    api.billing.subscription
      .get()
      .then(({ data }) => {
        if (alive && data) setSub(data as Sub)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  if (!sub) return null

  const unlimited = sub.messageQuota === 0
  const left = unlimited ? null : Math.max(0, sub.messageQuota - sub.usage)
  const ratio = unlimited ? 0 : Math.min(1, sub.usage / Math.max(1, sub.messageQuota))
  const tone = ratio >= 1 ? "bg-destructive" : ratio >= 0.8 ? "bg-amber-500" : "bg-primary"

  return (
    <Link
      href="/app/billing"
      className="mx-2 mb-1 block rounded-xl border bg-sidebar-accent/40 px-3 py-2.5 transition-colors hover:bg-sidebar-accent"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {t("quotaLabel")}
        </span>
        <span className="text-[11px] font-medium capitalize text-foreground">{sub.plan}</span>
      </div>

      {unlimited ? (
        <p className="mt-1 text-sm font-semibold text-foreground">{t("quotaUnlimited")}</p>
      ) : (
        <>
          <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
            {left?.toLocaleString("ru-RU").replace(/ /g, " ")}
            <span className="ml-1 text-[11px] font-normal text-muted-foreground">
              {t("quotaLeft")}
            </span>
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border">
            <div
              className={`h-full transition-all ${tone}`}
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
          {ratio >= 1 && <p className="mt-1.5 text-[11px] text-destructive">{t("quotaOut")}</p>}
        </>
      )}
    </Link>
  )
}
