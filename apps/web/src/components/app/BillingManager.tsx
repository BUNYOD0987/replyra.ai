"use client"

import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { TELEGRAM_URL } from "@/lib/contacts"
import { currentLoginPath } from "@/lib/session-expiry"
// Import from the /plans subpath, NOT the barrel: the @replyra/shared index
// re-exports net.ts (node:dns) which cannot be bundled into a client component.
import { BILLING_PERIODS, type BillingPeriodMonths, periodDiscountPct } from "@replyra/shared/plans"
import { ArrowRight, Check, Loader2, Sparkles } from "lucide-react"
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
/** Заявка на тариф, которую владелец платформы ещё не обработал. */
type PendingRequest = {
  planId: string
  periodMonths: number
  amountUzs: number
  telegramUrl: string
}

export default function BillingManager({ locale }: { locale: "uz" | "ru" | "en" }) {
  // Формат чисел как на лендинге: ru/uz — пробелы (узбекская конвенция для сум),
  // en — запятые. Убирает рассинхрон «7 584 000» (лендинг) vs «7,584,000» (кабинет).
  const fmt = (n: number) => new Intl.NumberFormat(locale === "en" ? "en-US" : "ru-RU").format(n)
  const tc = useTranslations("common")
  const t = useTranslations("billingB")
  const [plans, setPlans] = useState<Plan[]>([])
  const [sub, setSub] = useState<Sub | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [payError, setPayError] = useState("")
  const [loadError, setLoadError] = useState(false)
  const [period, setPeriod] = useState<BillingPeriodMonths>(1)
  // Пустой массив = оплата картой не подключена. Приходит из API, считается
  // от наличия мерчант-ключей — код оплаты при этом остаётся на месте.
  const [providers, setProviders] = useState<Array<"payme" | "click" | "polar">>([])
  // Отправленная заявка: карточка тарифа показывает подтверждение и ссылку на
  // бота вместо кнопки — повторное нажатие ничего бы не добавило. Приходит и с
  // сервера при загрузке: раньше после перезагрузки заявка «исчезала», кнопка
  // снова была активна, и человек отправлял вторую.
  const [requested, setRequested] = useState<PendingRequest | null>(null)

  const load = useCallback(async () => {
    try {
      const [p, s, r] = await Promise.all([
        api.billing.plans.get(),
        api.billing.subscription.get(),
        api.billing.requests.pending.get(),
      ])
      const unauthorized = [p.error, s.error].some(
        (e) => e && (e.status === 401 || e.status === 403),
      )
      if (unauthorized) {
        // На вход — с возвратом сюда же, вместе с ?plan= из ссылки на тариф.
        window.location.assign(currentLoginPath())
        return
      }
      if (p.error || s.error) {
        setLoadError(true)
        return
      }
      setLoadError(false)
      if (p.data) {
        setPlans(p.data.plans as Plan[])
        const pay = (p.data as { payments?: { payme: boolean; click: boolean; polar?: boolean } })
          .payments
        // Поля может не быть, если прод-API старее веба: они деплоятся
        // раздельно. Тогда показываем ручную активацию, а не обе кнопки:
        // неизвестность — это не разрешение брать деньги. Кнопка, ведущая в
        // отказ, хуже честной надписи «активируем вручную». Polar может
        // отсутствовать в старом прод-API — значит кнопки Polar нет, не ошибка.
        setProviders(
          pay
            ? ([pay.payme && "payme", pay.click && "click", pay.polar && "polar"].filter(
                Boolean,
              ) as Array<"payme" | "click" | "polar">)
            : [],
        )
      }
      if (s.data) setSub(s.data as Sub)
      // Сбой этого запроса страницу не ломает: без него карточки просто не
      // знают о заявке, а повторную всё равно отклонит сервер (409).
      if (r.data) setRequested(r.data.request)
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function pay(planId: string, provider: "payme" | "click" | "polar") {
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
      const body = error?.value as { error?: string; request?: PendingRequest } | undefined
      if (body?.error === "request_pending" && body.request) {
        // Заявка уже ждёт — например, отправлена из другой вкладки. Вторую
        // сервер не принимает; показываем ту, что ждёт, и говорим об этом.
        setRequested(body.request)
        setPayError(t("requestPending", { plan: planName(body.request.planId) }))
        return
      }
      if (error || !data || !("telegramUrl" in data)) {
        setPayError(t("requestFailed"))
        return
      }
      setRequested(data)
    } catch {
      setPayError(t("requestFailed"))
    } finally {
      setBusy(null)
    }
  }

  const planName = (id: string) => plans.find((p) => p.id === id)?.name[locale] ?? id
  const periodName = (months: number) =>
    months === 1 ? t("periodMonth") : months === 3 ? t("periodQuarter") : t("periodYear")

  const usagePct =
    sub && sub.messageQuota > 0
      ? Math.min(100, Math.round((sub.usage / sub.messageQuota) * 100))
      : 0
  const usageTone =
    usagePct >= 100 ? "bg-destructive" : usagePct >= 80 ? "bg-warning" : "bg-foreground"
  const currentPlanInfo = plans.find((p) => p.id === sub?.plan)
  const enterprise = plans.find((p) => p.id === "enterprise")
  const regular = plans.filter((p) => p.id !== "enterprise")

  return (
    <div className="flex flex-col gap-5">
      {payError && (
        <p
          role="alert"
          className="rounded-[14px] bg-destructive/[0.08] px-4 py-3 text-sm font-medium text-destructive"
        >
          {payError}
        </p>
      )}
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[14px] bg-destructive/[0.08] px-4 py-3 text-sm font-medium text-destructive"
        >
          <span>{tc("loadError")}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="underline underline-offset-2"
          >
            {tc("retry")}
          </button>
        </div>
      )}

      {/* Текущий тариф и расход — одной полосой: цифра решает, отвечает ли
          агент клиентам прямо сейчас. */}
      {sub && (
        <section className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-[20px] border bg-card p-5 sm:p-6">
          <div className="flex min-w-0 flex-1 basis-80 flex-col gap-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              {/* Название из справочника тарифов, а не сырой id: на карточках
                  ниже тариф называется «Start», а здесь показывалось «Free». */}
              <h2 className="text-lg font-extrabold tracking-[-0.02em]">
                {t("yourPlan", { plan: currentPlanInfo?.name[locale] ?? sub.plan })}
              </h2>
              <span className="text-sm text-muted-foreground">
                {sub.periodEnd
                  ? // До какой даты оплачено: после окончания периода агент
                    // переходит на бесплатный тариф и может замолчать.
                    t("paidUntil", {
                      date: new Date(sub.periodEnd).toLocaleDateString(
                        locale === "en" ? "en-US" : "ru-RU",
                        { day: "2-digit", month: "long", year: "numeric" },
                      ),
                    })
                  : // Enterprise тоже с ценой 0 («по договору») и может быть
                    // выдан бессрочно — но он не бесплатный.
                    currentPlanInfo &&
                      currentPlanInfo.priceUZS === 0 &&
                      currentPlanInfo.id !== "enterprise"
                    ? t("freeForever")
                    : null}
              </span>
            </div>
            {sub.messageQuota > 0 && (
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className={`h-full rounded-full ${usageTone}`}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            )}
            <span className="font-mono text-[13px] text-foreground/75 tabular-nums">
              {sub.messageQuota === 0
                ? t("usageUnlimited", { used: fmt(sub.usage) })
                : t("usageLine", { used: fmt(sub.usage), total: fmt(sub.messageQuota) })}
            </span>
          </div>
          <p className="max-w-[20rem] text-[15px] leading-normal text-foreground/75">
            {t("limitNote")}
          </p>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("plansTitle")}</h2>
        <fieldset
          aria-label={t("periodLabel")}
          className="min-w-0 flex gap-0.5 rounded-full border bg-card p-1"
        >
          {BILLING_PERIODS.map((p) => {
            const active = period === p.months
            return (
              <button
                key={p.months}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(p.months)}
                className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.months === 1
                  ? t("periodMonth")
                  : p.months === 3
                    ? t("periodQuarter")
                    : t("periodYear")}
                {p.discountPct > 0 && (
                  <span className={active ? "opacity-90" : "text-link"}>−{p.discountPct}%</span>
                )}
              </button>
            )
          })}
        </fieldset>
      </div>

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {regular.map((plan) => {
          const isCurrent = sub?.plan === plan.id
          const paid = plan.priceUZS > 0
          const isRequested = requested?.planId === plan.id
          const total = periodTotal(plan.priceUZS, period)
          return (
            <div
              key={plan.id}
              className={`flex h-full flex-col gap-4 rounded-[20px] bg-card p-5 ${
                isRequested || (plan.popular && !isCurrent)
                  ? "border-[1.5px] border-foreground"
                  : "border"
              }`}
            >
              <div className="flex flex-col gap-1.5">
                <h3 className="text-lg font-extrabold tracking-[-0.02em]">{plan.name[locale]}</h3>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-mono text-[26px] leading-tight font-medium tracking-[-0.02em] whitespace-nowrap tabular-nums">
                    {paid ? fmt(total) : "0"}
                  </span>
                  {/* Валюта нужна при любом периоде: на «3 месяца» и «Год»
                      карточка выводила голое число. */}
                  <span className="text-[13px] text-muted-foreground">
                    {paid ? (period === 1 ? t("perMonth") : t("currencyUnit")) : t("freeForever")}
                  </span>
                </div>
                {paid && period > 1 && (
                  <span className="text-xs text-muted-foreground">
                    {t("perMonthEq", { price: fmt(Math.round(total / period)) })}
                  </span>
                )}
                <span className="text-[13px] text-foreground/75">
                  {plan.messageQuota === 0
                    ? t("unlimited")
                    : `${fmt(plan.messageQuota)} ${t("messagesUnit")}`}
                </span>
                <span className="mt-1 inline-flex items-center gap-1.5 self-start rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground/80">
                  <Sparkles className="size-3" /> {plan.modelLabel}
                </span>
              </div>

              {isCurrent ? (
                <span className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-5 text-[15px] font-semibold text-muted-foreground">
                  {t("yourPlanShort")}
                </span>
              ) : !paid ? null : providers.length === 0 ? (
                /* Онлайн-оплата выключена (PAYMENTS_READY) — покупка идёт
                   заявкой: владелец получает уведомление и включает тариф
                   руками. Кнопка провайдера здесь привела бы только в тупик. */
                isRequested && requested ? (
                  <div
                    className="flex flex-col gap-1.5 rounded-2xl bg-online-soft p-3.5"
                    aria-live="polite"
                  >
                    <p className="flex items-center gap-1.5 text-[15px] font-bold text-link">
                      <Check className="size-4" /> {t("requestSent")}
                    </p>
                    {/* Период и сумма — из самой заявки: переключатель периода
                        над карточками мог с тех пор смениться. */}
                    <p className="text-[13px] font-semibold text-foreground/80 tabular-nums">
                      {periodName(requested.periodMonths)} · {fmt(requested.amountUzs)}{" "}
                      {t("currencyUnit")} · {t("requestAwaiting")}
                    </p>
                    <p className="text-[13px] leading-normal text-foreground/80">
                      {t("requestSentHint")}
                    </p>
                    <a
                      href={requested.telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-link hover:underline"
                    >
                      {t("requestOpenTelegram")}
                      <ArrowRight className="size-4" />
                    </a>
                  </div>
                ) : requested ? (
                  // Уже ждёт заявка на другой тариф: вторую сервер не примет,
                  // а кнопка, ведущая в отказ, хуже честной надписи.
                  <p className="text-[13px] leading-normal text-muted-foreground">
                    {t("requestPending", { plan: planName(requested.planId) })}
                  </p>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => void requestPlan(plan.id)}
                    disabled={busy !== null}
                  >
                    {busy === `${plan.id}:request` && <Loader2 className="size-4 animate-spin" />}
                    {t("payManual")}
                  </Button>
                )
              ) : (
                <div
                  className={`grid gap-2 ${providers.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
                >
                  {providers.map((prov) => (
                    <Button key={prov} onClick={() => pay(plan.id, prov)} disabled={busy !== null}>
                      {busy === `${plan.id}:${prov}` ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : // polar — не название провайдера, а суть: клиент видит,
                      // чем платит. Payme/Click — узнаваемые бренды, их
                      // подпись и так совпадает с системным именем.
                      prov === "polar" ? (
                        t("payPolar")
                      ) : (
                        prov
                      )}
                    </Button>
                  ))}
                </div>
              )}

              <ul className="flex flex-col gap-2">
                {plan.features[locale]?.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-foreground/80">
                    <Check className="mt-0.5 size-4 shrink-0 text-online" />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      {/* Enterprise — «по договорённости»: priceUZS: 0 в plans.ts значил
          «цена по запросу», и карточка показывала «0 сум/мес» с безлимитом,
          будто самый дорогой тариф — бесплатный. Отдельной полосой: у него
          нет цены, которую можно сравнить с соседями. */}
      {enterprise && (
        <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[20px] border bg-card p-5 sm:p-6">
          <div className="min-w-0 flex-1 basis-72">
            <h3 className="text-lg font-extrabold tracking-[-0.02em]">{enterprise.name[locale]}</h3>
            <p className="mt-1 text-[15px] leading-normal text-foreground/75">
              {enterprise.features[locale]?.slice(1).join(", ")}
            </p>
          </div>
          {/* «Свяжитесь с нами» вело на mailto с адресом на незарегистрированном
              домене: письмо отбивалось. Telegram-канал живой. */}
          <Button asChild variant="outline">
            <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
              {t("contactUs")}
            </a>
          </Button>
        </section>
      )}

      {/* Подпись обязана совпадать с тем, что человек видит на кнопках. */}
      <p className="text-[13px] leading-normal text-muted-foreground">
        {providers.length === 0 ? t("payUnavailable") : t("payNote")}
      </p>
    </div>
  )
}
