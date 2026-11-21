import type { PlanRequest } from "@replyra/db/schema"
import {
  BILLING_PERIODS,
  type BillingPeriodMonths,
  PAID_PLANS,
  PLANS,
  type PlanId,
  VOICE_PLANS,
  getPlan,
  isBillingPeriod,
  periodPriceUZS,
} from "@replyra/shared"
import { Elysia, t } from "elysia"
import { createCheckoutSession } from "../../services/billing"
import { buildCheckoutUrl, isProviderConfigured } from "../../services/checkout-url"
import { createPolarCheckout, isPolarConfigured } from "../../services/polar"
import { createPlanRequest, getPendingPlanRequest, salesBotLink } from "../../services/sales"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/** Заявка глазами клиента: без служебных полей консоли продаж. */
function requestView(r: PlanRequest) {
  return {
    id: r.id,
    planId: r.planId,
    periodMonths: r.periodMonths,
    amountUzs: r.amountUzs,
    telegramUrl: salesBotLink(`req_${r.id}`),
  }
}

/**
 * Public billing module: plans list + authenticated checkout link generation.
 * The webhook endpoints (payme/click) are separate modules mounted alongside.
 */
export const billingModule = new Elysia({ prefix: "/billing", tags: ["billing"] })
  .use(authPlugin)
  // Public: list all plans (no auth required — for landing page pricing)
  .get("/plans", () => ({
    plans: Object.values(PLANS).filter((p) => p.id !== "start"),
    // Тарифы на звонки — только когда голос действительно включён. Раньше
    // цены (1500 и 1200 сум за минуту) отдавались всегда, хотя голоса нет:
    // ни номера, ни способа включить его у агента. Ответ этого маршрута
    // публичный, его читают и люди, и ИИ-ассистенты через llms.txt — цена на
    // несуществующую услугу выглядит как обещание, которое некому исполнить.
    voice: process.env.NEXT_PUBLIC_VOICE_READY === "true" ? VOICE_PLANS : [],
    paid: PAID_PLANS,
    periods: BILLING_PERIODS,
    // Какие способы оплаты реально готовы принять деньги. Пока рубильник
    // PAYMENTS_READY выключен, Click/Payme всегда false: кабинет показывает
    // ручную активацию вместо кнопок провайдеров. Вернуть оплату = флаг +
    // ключи. Polar — отдельный рубильник: свой токен и свой секрет вебхука.
    payments: {
      payme: isProviderConfigured("payme"),
      click: isProviderConfigured("click"),
      polar: isPolarConfigured(),
    },
  }))
  /**
   * Заявка на тариф — покупка, пока онлайн-оплата отложена. Аккаунт, тариф и
   * сумма известны сразу, поэтому владельцу не нужно выяснять, кто пишет.
   * Возвращает ссылку на бота-продавца: по ней клиент получает мгновенное
   * подтверждение, а позже — сообщение, что тариф включён.
   */
  .post(
    "/requests",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const res = await createPlanRequest({
        workspaceId: ws.id,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        planId: body.planId,
        periodMonths: body.period ?? 1,
      })
      if (!res.ok) {
        // Уже ждёт заявка на другой тариф или период: вторую не принимаем, а
        // возвращаем ту, что ждёт, — кабинет покажет, на что она.
        if (res.error === "request_pending") {
          set.status = 409
          return { error: res.error, request: requestView(res.request) }
        }
        set.status = 400
        return { error: res.error }
      }
      set.status = res.reused ? 200 : 201
      return requestView(res.request)
    },
    {
      auth: true,
      body: t.Object({ planId: t.String(), period: t.Optional(t.Number()) }),
    },
  )
  /**
   * Ожидающая заявка воркспейса. Без неё после перезагрузки страница тарифов
   * забывала об отправленной заявке: кнопка снова была активна, и человек,
   * не видя подтверждения, отправлял вторую.
   */
  .get(
    "/requests/pending",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const pending = await getPendingPlanRequest(ws.id)
      return { request: pending ? requestView(pending) : null }
    },
    { auth: true },
  )
  // Authenticated: generate a checkout URL for a plan + provider
  .post(
    "/checkout",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const plan = getPlan(body.planId)
      if (!plan) {
        set.status = 400
        return { error: "invalid_plan" }
      }
      if (!PAID_PLANS.includes(plan.id as PlanId)) {
        set.status = 400
        return { error: "plan_is_free" }
      }

      const period = (body.period ?? 1) as number
      if (!isBillingPeriod(period)) {
        set.status = 400
        return { error: "invalid_period" }
      }
      const periodMonths: BillingPeriodMonths = period
      const amountUZS = periodPriceUZS(plan, periodMonths)

      // Record the checkout intent BEFORE handing out the redirect URL. The
      // webhooks (Click prepare / Payme CreateTransaction / Polar order.paid)
      // only accept transactions that match a pending session, so a leaked
      // webhook secret cannot activate subscriptions for arbitrary workspace
      // ids. The session stores the discounted period total the webhooks then
      // validate against.
      await createCheckoutSession({
        workspaceId: ws.id,
        planId: plan.id,
        provider: body.provider,
        periodMonths,
      })

      let checkoutUrl: string
      if (body.provider === "polar") {
        // Polar: чекаут создаётся их API — URL приходит из ответа, строить
        // его самим нельзя. Сессия всё равно записана: вебхук потребит её.
        try {
          checkoutUrl = await createPolarCheckout({
            planId: plan.id,
            periodMonths,
            workspaceId: ws.id,
            customerEmail: user.email,
          })
        } catch (err) {
          console.error("[billing] polar checkout", err)
          set.status = 503
          return { error: "billing_not_configured" }
        }
        return { checkoutUrl, amountUZS, periodMonths }
      }

      try {
        checkoutUrl = buildCheckoutUrl(body.provider, plan.id, ws.id, amountUZS)
      } catch (err) {
        // Missing merchant credentials in production: fail with a clear message
        // instead of a 500 or a dead sandbox link that can't collect money.
        console.error("[billing] checkout url", err)
        set.status = 503
        return { error: "billing_not_configured" }
      }

      return { checkoutUrl, amountUZS, periodMonths }
    },
    {
      auth: true,
      body: t.Object({
        planId: t.String(),
        provider: t.Union([t.Literal("payme"), t.Literal("click"), t.Literal("polar")]),
        period: t.Optional(t.Number()),
      }),
    },
  )
  // Authenticated: current subscription + usage
  .get(
    "/subscription",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const { getWorkspaceSubscription } = await import("../../services/billing")
      const { getMonthUsage } = await import("../../services/quota")
      const sub = await getWorkspaceSubscription(ws.id)
      // periodEnd обязателен: без него окно считается от 1-го числа
      // календарного месяца, а сам лимит (checkQuota) — от начала ОПЛАЧЕННОГО
      // периода. Клиент, купивший тариф 20-го числа, видел на странице
      // «Оплата» расход, накопленный до покупки, и мог зря взять апгрейд.
      const usage = await getMonthUsage(ws.id, sub.periodEnd)
      return {
        plan: sub.plan,
        status: sub.status,
        messageQuota: sub.messageQuota,
        periodEnd: sub.periodEnd,
        usage: usage,
      }
    },
    { auth: true },
  )
