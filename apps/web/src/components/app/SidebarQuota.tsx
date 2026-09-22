"use client"

import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
// Из подпути /plans, а не из barrel: индекс @replyra/shared реэкспортирует
// net.ts (node:dns), который не собирается в клиентский компонент.
import { getPlan } from "@replyra/shared/plans"
import { useFormatter, useLocale, useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Sub = { plan: string; messageQuota: number; usage: number }

/**
 * Тариф и расход сообщений внизу меню.
 *
 * Раньше это было видно только на странице «Оплаты», хотя цифра решает
 * судьбу продукта: когда сообщения кончаются, агент перестаёт отвечать
 * клиентам. Владелец узнавал об этом от самих клиентов.
 *
 * Полоса чёрная, к 80 % оранжевеет, на исходе краснеет — к концу и надо
 * реагировать. В свёрнутом меню карточка прячется: в 48 px она не читается.
 */
export default function SidebarQuota({ initial = null }: { initial?: Sub | null }) {
  const t = useTranslations("app")
  const locale = useLocale() as "uz" | "ru" | "en"
  const format = useFormatter()
  // С сервера — вместе со страницей; запрос из браузера только если сервер
  // не смог (например, API ответил ошибкой).
  const [sub, setSub] = useState<Sub | null>(initial)

  // biome-ignore lint/correctness/useExhaustiveDependencies: только при монтировании
  useEffect(() => {
    if (initial) return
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
  // Пустой счётчик «0 из 500» на первом заходе выглядит как счёт до того,
  // как человек вообще что-то спросил. Покажем, когда расход появится.
  if (sub.messageQuota > 0 && sub.usage === 0) return null

  const unlimited = sub.messageQuota === 0
  const ratio = unlimited ? 0 : Math.min(1, sub.usage / Math.max(1, sub.messageQuota))
  const tone = ratio >= 1 ? "bg-destructive" : ratio >= 0.8 ? "bg-warning" : "bg-foreground"

  return (
    <Link
      href="/app/billing"
      className="mx-1 flex flex-col gap-2 rounded-2xl border bg-background/60 p-3.5 transition-colors hover:border-foreground/25 group-data-[collapsible=icon]:hidden"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-bold text-foreground">{t("quotaLabel")}</span>
        {/* Название из справочника тарифов, а не сырой id: в сайдбаре стояло
            «Free», а на странице «Оплата» тот же тариф назывался «Start». */}
        <span className="truncate text-xs text-muted-foreground">
          {getPlan(sub.plan)?.name[locale] ?? sub.plan}
        </span>
      </div>

      {unlimited ? (
        <span className="text-sm font-semibold text-foreground">{t("quotaUnlimited")}</span>
      ) : (
        <>
          <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
            <div
              className={cn("h-full rounded-full transition-all", tone)}
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
          <span className="font-mono text-xs text-foreground/75 tabular-nums">
            {t("quotaOf", {
              used: format.number(sub.usage),
              total: format.number(sub.messageQuota),
            })}
          </span>
          {ratio >= 1 && (
            <span className="text-xs font-semibold text-destructive">{t("quotaOut")}</span>
          )}
        </>
      )}
      <span className="text-[13px] font-bold text-link">{t("quotaChange")}</span>
    </Link>
  )
}
