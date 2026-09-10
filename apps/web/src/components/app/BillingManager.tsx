"use client"

import { useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import { TELEGRAM_URL } from "@/lib/contacts"
// Import from the /plans subpath, NOT the barrel: the @replyra/shared index
// re-exports net.ts (node:dns) which cannot be bundled into a client component.
import { BILLING_PERIODS, type BillingPeriodMonths, periodDiscountPct } from "@replyra/shared/plans"
import { Check, Loader2, Sparkles } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"

/** Discounted total (UZS) for buying a plan for `months` — mirrors the server's
 * periodPriceUZS (kept in sync via the shared periodDiscountPct). */
const periodTotal = (priceUZS: number, months: number) =>
  Math.round(priceUZS * months * (1 - periodDiscountPct(months) / 100))

type Plan = {
  id: string
  name: { uz: string; ru: string; en: string }
  priceUZS: number
  messageQuota: number
  modelLabel: string
  features: { uz: string[]; ru: string[]; en: string[] }
  popular?: boolean
}
type Sub = {
  plan: string
  status: string
  messageQuota: number
  usage: number
  /** Дата окончания оплаченного периода; null у бесплатного тарифа. */
  periodEnd?: string | null
}

export default function BillingManager({ locale }: { locale: "uz" | "ru" | "en" }) {
  // Формат чисел как на лендинге: ru/uz — пробелы (узбекская конвенция для сум),
  // en — запятые. Убирает рассинхрон «7 584 000» (лендинг) vs «7,584,000» (кабинет).
  const fmt = (n: number) => new Intl.NumberFormat(locale === "en" ? "en-US" : "ru-RU").format(n)
  const tc = useTranslations("common")
  const t = useTranslations("billingB")
  const router = useRouter()
  const [plans, setPlans] = useState<Plan[]>([])
  const [sub, setSub] = useState<Sub | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [payError, setPayError] = useState("")
  const [loadError, setLoadError] = useState(false)
  const [period, setPeriod] = useState<BillingPeriodMonths>(1)
  // Пустой массив = оплата картой не подключена. Приходит из API, считается
  // от наличия мерчант-ключей — код оплаты при этом остаётся на месте.
  const [providers, setProviders] = useState<Array<"payme" | "click">>([])
  // Отправленная заявка: карточка тарифа показывает подтверждение и ссылку на
  // бота вместо кнопки — повторное нажатие ничего бы не добавило.
  const [requested, setRequested] = useState<{ planId: string; telegramUrl: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([api.billing.plans.get(), api.billing.subscription.get()])
      const unauthorized = [p.error, s.error].some(
        (e) => e && (e.status === 401 || e.status === 403),
      )
      if (unauthorized) {
        router.push("/login")
        return
      }
      if (p.error || s.error) {
        setLoadError(true)
        return
      }
      setLoadError(false)
      if (p.data) {
        setPlans(p.data.plans as Plan[])
        const pay = (p.data as { payments?: { payme: boolean; click: boolean } }).payments
        // Поля может не быть, если прод-API старее веба: они деплоятся
        // раздельно. Тогда показываем ручную активацию, а не обе кнопки:
        // неизвестность — это не разрешение брать деньги. Кнопка, ведущая в
        // отказ, хуже честной надписи «активируем вручную».
        setProviders(
          pay
            ? ([pay.payme && "payme", pay.click && "click"].filter(Boolean) as Array<
                "payme" | "click"
              >)
            : [],
        )
      }
      if (s.data) setSub(s.data as Sub)
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true)
    }
  }, [router])

  useEffect(() => {
    void load()
  }, [load])

  async function pay(planId: string, provider: "payme" | "click") {
    setBusy(`${planId}:${provider}`)
    setPayError("")
    try {
      const { data, error } = await api.billing.checkout.post({ planId, provider, period })
      if (error || !data?.checkoutUrl) {
        // Ошибка проглатывалась молча: спиннер гас, ничего не происходило, и
        // человек жал кнопку снова и снова. Причём это не редкий случай, а
        // штатное состояние прода — боевых мерчант-ключей ещё нет, и API
        // отвечает billing_not_configured.
        const code = (error?.value as { error?: string } | undefined)?.error
        setPayError(code === "billing_not_configured" ? t("payUnavailable") : t("payFailed"))
        return
      }
      window.location.href = data.checkoutUrl // redirect to provider checkout
    } catch {
      setPayError(t("payFailed"))
    } finally {
      setBusy(null)
    }
  }

  /**
   * Заявка на тариф вместо голой ссылки на бота. Раньше «Активировать
   * вручную» открывал бота без тарифа и без аккаунта: отвечал ИИ, давал номер
   * владельца, там заново спрашивали email. Теперь заявка сразу знает аккаунт,
   * тариф, период и сумму, владельцу приходит уведомление, а ссылка ведёт в
   * бота так, что он мгновенно подтверждает именно эту заявку.
   */
  async function requestPlan(planId: string) {
    setBusy(`${planId}:request`)
    setPayError("")
    try {
      const { data, error } = await api.billing.requests.post({ planId, period })
      if (error || !data?.telegramUrl) {
        setPayError(t("requestFailed"))
        return
      }
      setRequested({ planId, telegramUrl: data.telegramUrl })
    } catch {
      setPayError(t("requestFailed"))
    } finally {
      setBusy(null)
    }
  }

  const usagePct =
    sub && sub.messageQuota > 0
      ? Math.min(100, Math.round((sub.usage / sub.messageQuota) * 100))
      : 0

  return (
    <div className="space-y-8">
      {payError && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          {payError}
        </p>
      )}
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive"
        >
          <span>{tc("loadError")}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            {tc("retry")}
          </button>
        </div>
      )}
      {/* Current subscription */}
      {sub && (
        <div className="rounded-2xl border bg-card shadow-xs p-6">
          <span className="text-xs text-muted-foreground uppercase tracking-wider">
            {t("currentPlan")}
          </span>
          {/* Название из справочника тарифов, а не сырой английский id: на
              карточках ниже тариф называется «Start», а здесь показывалось
              «Free» — два разных слова про одно и то же. */}
          <div className="mt-2 text-3xl font-bold text-foreground">
            {plans.find((p) => p.id === sub.plan)?.name[locale] ?? sub.plan}
          </div>
          {sub.periodEnd && (
            // До какой даты оплачено — этого в кабинете не было нигде, хотя
            // после окончания периода агент переходит на бесплатный тариф и
            // может замолчать на середине месяца.
            <div className="mt-1 text-sm text-muted-foreground">
              {t("paidUntil", {
                date: new Date(sub.periodEnd).toLocaleDateString(
                  locale === "en" ? "en-US" : "ru-RU",
                  { day: "2-digit", month: "long", year: "numeric" },
                ),
              })}
            </div>
          )}
          <div className="mt-6 max-w-md">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-foreground/80">{t("messages")}</span>
              <span className="text-muted-foreground">
                {fmt(sub.usage)} / {sub.messageQuota === 0 ? "∞" : fmt(sub.messageQuota)}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-accent overflow-hidden">
              <div className="h-full rounded-full bg-primary" style={{ width: `${usagePct}%` }} />
            </div>
          </div>
        </div>
      )}

      {/* Billing period selector */}
      <div className="flex justify-center">
        <div className="inline-flex items-center gap-1 rounded-xl border bg-card p-1">
          {BILLING_PERIODS.map((p) => {
            const active = period === p.months
            return (
              <button
                key={p.months}
                type="button"
                onClick={() => setPeriod(p.months)}
                className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground/70 hover:text-foreground"
                }`}
              >
                {p.months === 1
                  ? t("periodMonth")
                  : p.months === 3
                    ? t("periodQuarter")
                    : t("periodYear")}
                {p.discountPct > 0 && (
                  <span
                    className={`text-[11px] font-semibold ${active ? "opacity-90" : "text-primary"}`}
                  >
                    −{p.discountPct}%
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Plans */}
      <div className="grid md:grid-cols-3 gap-5">
        {plans.map((plan) => {
          const isCurrent = sub?.plan === plan.id
          const paid = plan.priceUZS > 0
          // Enterprise — «по договорённости»: priceUZS: 0 в plans.ts значил
          // «цена по запросу», а карточка показывала «0 сум/мес» с безлимитом,
          // будто самый дорогой тариф — бесплатный.
          const byQuote = plan.id === "enterprise"
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border bg-card shadow-xs p-6 flex flex-col ${
                plan.popular ? "border-primary/50" : ""
              }`}
            >
              <div className="text-xl font-semibold text-foreground">{plan.name[locale]}</div>
              <div className="mt-2">
                <span className="text-2xl font-bold text-foreground">
                  {byQuote
                    ? t("byQuote")
                    : plan.priceUZS === 0
                      ? "0"
                      : fmt(periodTotal(plan.priceUZS, period))}
                </span>
                {!byQuote && plan.priceUZS > 0 && period === 1 && (
                  <span className="text-sm text-muted-foreground font-normal">
                    {" "}
                    {t("perMonth")}
                  </span>
                )}
                {/* Валюта нужна и здесь: суффикс «сум/мес» показывался только
                    при period === 1, поэтому на «3 месяца» и «Год» карточка
                    выводила голое число («7 584 000» вместо «7 584 000 сум»).
                    За период — единица без «/мес», период уже назван кнопкой
                    выше; пересчёт на месяц идёт отдельной строкой ниже. */}
                {!byQuote && plan.priceUZS > 0 && period > 1 && (
                  <>
                    <span className="text-sm text-muted-foreground font-normal">
                      {" "}
                      {t("currencyUnit")}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground font-normal">
                      {t("perMonthEq", {
                        price: fmt(Math.round(periodTotal(plan.priceUZS, period) / period)),
                      })}
                    </span>
                  </>
                )}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {byQuote
                  ? t("customTerms")
                  : plan.messageQuota === 0
                    ? t("unlimited")
                    : `${fmt(plan.messageQuota)} ${t("messagesUnit")}`}
              </div>
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary">
                <Sparkles className="h-3 w-3" /> {plan.modelLabel}
              </div>

              <ul className="mt-4 space-y-2 flex-1">
                {plan.features[locale]?.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-foreground/80">
                    <Check className="h-4 w-4 text-success mt-0.5 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>

              {isCurrent ? (
                <div className="mt-5 text-center text-sm text-muted-foreground py-2.5">
                  {t("currentPlan")}
                </div>
              ) : byQuote ? (
                /* «Свяжитесь с нами» для тарифа по запросу вело на mailto с
                   адресом на незарегистрированном домене: письмо отбивалось, а
                   владелец считал, что заявку отправил. Telegram-канал живой. */
                <a
                  href={TELEGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 rounded-lg border border-primary/50 px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary/10 text-center"
                >
                  {t("contactUs")}
                </a>
              ) : paid && providers.length === 0 ? (
                /* Онлайн-оплата выключена (PAYMENTS_READY) — покупка идёт
                   заявкой: владелец получает уведомление и включает тариф
                   руками. Кнопка провайдера здесь привела бы только в тупик. */
                requested?.planId === plan.id ? (
                  <div
                    className="mt-5 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2.5 text-sm"
                    aria-live="polite"
                  >
                    <p className="font-semibold text-foreground">{t("requestSent")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{t("requestSentHint")}</p>
                    <a
                      href={requested.telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      {t("requestOpenTelegram")}
                    </a>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void requestPlan(plan.id)}
                    disabled={busy !== null}
                    className="mt-5 flex items-center justify-center gap-2 rounded-lg border border-primary/50 px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
                  >
                    {busy === `${plan.id}:request` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
                    {t("payManual")}
                  </button>
                )
              ) : paid ? (
                <div
                  className={`mt-5 grid gap-2 ${providers.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
                >
                  {providers.map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => pay(plan.id, prov)}
                      disabled={busy !== null}
                      className="rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 flex items-center justify-center gap-1.5 capitalize"
                    >
                      {busy === `${plan.id}:${prov}` ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        prov
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-5 text-center text-sm text-muted-foreground py-2.5">
                  {t("free")}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Подпись обязана совпадать с тем, что человек видит на кнопках.
          Раньше здесь всегда стояло «Оплата через Payme или Click. Тестовый
          режим» — при том что режим не тестовый, а оплаты нет вовсе. */}
      <p className="text-xs text-muted-foreground">
        {providers.length === 0 ? t("payUnavailable") : t("payNote")}
      </p>
    </div>
  )
}
