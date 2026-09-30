"use client"

import { Button } from "@/components/ui/button"
import { TELEGRAM_URL } from "@/lib/contacts"
import { cn } from "@/lib/utils"
import {
  BILLING_PERIODS,
  type BillingPeriodMonths,
  PLANS,
  periodDiscountPct,
  periodPriceUZS,
} from "@replyra/shared/plans"
import { Check } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"
import StartLink from "./StartLink"

type Loc = "ru" | "uz" | "en"
// Порядок витрины. Lite — тариф, закрывающий разрыв между 0 и 790 000, —
// выделен: для небольшого магазина это первый разумный шаг.
const ORDER = ["free", "lite", "pro", "business"] as const
const FEATURED = "lite"

/**
 * Тарифы. Цены и составы — из @replyra/shared/plans, того же источника, что и
 * биллинг: лендинг не может обещать не то, что включит кабинет.
 *
 * Пока регистрация закрыта, кнопки тарифов ведут в Telegram (см. StartLink).
 */
export default function PricingSection({ signupsOpen }: { signupsOpen: boolean }) {
  const t = useTranslations("home.pricing")
  const tClosed = useTranslations("home.closed")
  const locale = useLocale() as Loc
  const [months, setMonths] = useState<BillingPeriodMonths>(1)
  const fmt = new Intl.NumberFormat(locale === "en" ? "en-US" : "ru-RU")
  const periodLabel: Record<number, string> = {
    1: t("periodMonth"),
    3: t("periodQuarter"),
    12: t("periodYear"),
  }

  return (
    <div className="flex flex-col gap-6">
      <fieldset
        aria-label={t("periodLabel")}
        className="min-w-0 inline-flex w-fit gap-0.5 self-start rounded-full border border-border bg-card p-1 lg:self-end"
      >
        {BILLING_PERIODS.map((p) => (
          <button
            key={p.months}
            type="button"
            aria-pressed={months === p.months}
            onClick={() => setMonths(p.months)}
            className={cn(
              "h-10 rounded-full px-4 text-sm font-bold transition-colors",
              months === p.months
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {periodLabel[p.months]}
            {p.discountPct > 0 && (
              <span className="ml-1 font-semibold opacity-80">−{p.discountPct}%</span>
            )}
          </button>
        ))}
      </fieldset>

      {/* Карточки — подсетка (subgrid) на 4 строки: название, цена, кнопка,
          состав. Строки общие для карточек одного ряда, поэтому кнопки стоят
          на одной линии при любой высоте блока цены. Раньше в режимах
          «3 месяца» и «Год» кнопка Start (у неё нет строки «в месяц»)
          стояла выше платных на 34 px, а перенос подписи периода добавлял
          разницу уже между платными. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {ORDER.map((id) => {
          const plan = PLANS[id]
          const featured = id === FEATURED
          const free = plan.priceUZS === 0
          const total = free ? 0 : periodPriceUZS(plan, months)
          const pct = periodDiscountPct(months)
          return (
            <div
              key={id}
              className={cn(
                "row-span-4 grid grid-rows-subgrid gap-4 rounded-[22px] bg-card p-6",
                featured ? "border-2 border-foreground" : "border border-border",
              )}
            >
              {/* Бейдж — в строку с названием: невидимая полоса под него у
                  остальных тарифов читалась как сдвиг вёрстки. */}
              <div className="flex min-h-7 flex-wrap items-center gap-2">
                <span className="text-xl font-extrabold">{plan.name[locale]}</span>
                {featured && (
                  <span className="rounded-full bg-brand/20 px-2.5 py-1 text-xs font-bold text-brand">
                    {t("badge")}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1">
                {/* Подпись периода переносится целиком, а не «сум за 12 / мес.». */}
                <div className="flex flex-wrap items-baseline gap-x-2">
                  {/* Цена — Onest с табличными цифрами: моно читалась как код. */}
                  <span className="text-[34px] font-extrabold tracking-[-0.02em] tabular-nums">
                    {fmt.format(total)}
                  </span>
                  <span className="text-sm whitespace-nowrap text-muted-foreground">
                    {free
                      ? t("forever")
                      : months === 1
                        ? t("perMonth")
                        : t("perPeriod", { months })}
                  </span>
                </div>
                {!free && months > 1 && (
                  <span className="text-[13px] text-link">
                    {t("monthly", { price: fmt.format(Math.round(total / months)), pct })}
                  </span>
                )}
              </div>
              <Button asChild variant={featured ? "default" : "outline"} className="w-full">
                <StartLink open={signupsOpen}>
                  {signupsOpen
                    ? free
                      ? t("ctaFree")
                      : t("ctaPaid")
                    : free
                      ? tClosed("cta")
                      : tClosed("ctaPlan")}
                </StartLink>
              </Button>
              <ul className="flex flex-col gap-2.5">
                {plan.features[locale].map((f) => (
                  <li key={f} className="flex gap-2 text-[15px] leading-snug text-muted-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-online" strokeWidth={2.6} />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      {/* Раньше блок был сплошным bg-primary: на всегда тёмной главной это
          белый прямоугольник, спорящий с кнопками. Теперь карточка. */}
      <div className="flex flex-col items-start gap-5 rounded-[22px] border border-border bg-card p-6 sm:flex-row sm:items-center lg:p-7">
        <div className="flex flex-1 flex-col gap-1.5">
          <span className="text-xl font-extrabold">{t("entTitle")}</span>
          <span className="text-[15px] leading-relaxed text-muted-foreground">{t("entDesc")}</span>
        </div>
        <Button asChild className="shrink-0">
          <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
            {t("entCta")}
          </a>
        </Button>
      </div>
    </div>
  )
}
