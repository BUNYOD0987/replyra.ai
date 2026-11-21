import { createHmac, timingSafeEqual } from "node:crypto"
import { type PlanId, getPlan, isBillingPeriod } from "@replyra/shared"
import { Elysia, t } from "elysia"
import {
  confirmPayment,
  consumeCheckoutSession,
  createPayment,
  findPayment,
  findPendingCheckoutSession,
  revokeSubscriptionAfterRefund,
  transitionPayment,
} from "../../services/billing"

/**
 * Polar webhook — подтверждение оплат картой / Apple Pay / Google Pay.
 *
 * Polar шлёт события по спецификации Standard Webhooks (как Svix):
 * заголовки webhook-id, webhook-timestamp, webhook-signature, подпись —
 * HMAC-SHA256 от строки `id.timestamp.body`, ключ — секрет вебхука
 * (POLAR_WEBHOOK_SECRET, он хранится уже в base64). Без проверки подписи
 * этот эндпоинт активировал бы тарифы кому угодно — поэтому фейл-клоуз.
 *
 * События:
 *  - order.paid      — оплата прошла: создаём платёж, выдаём тариф.
 *  - refund.created  — возврат: отменяем платёж и снимаем тариф.
 *
 * Идемпотентность — как у Click/Payme: внешний id (order.id) + статус
 * платежа; повторный вебхук того же order отвечает успехом без дублей.
 *
 * Метадата чекаута (workspace_id, plan_id, period_months) создаётся только
 * нашим API-токеном (services/polar.ts), поэтому составить её со стороны
 * нельзя; подпись гарантирует, что событие пришло от Polar.
 */
const TIMESTAMP_TOLERANCE_SECONDS = 300 // 5 минут, стандарт Standard Webhooks

type PolarOrderPayload = {
  id?: string
  order_id?: string
  amount?: number
  total_amount?: number
  net_amount?: number
  currency?: string
  status?: string
  metadata?: Record<string, unknown> | null
}

function verifyPolarSignature(args: {
  id: string | undefined
  timestamp: string | undefined
  signature: string | undefined
  body: string
}): boolean {
  const secret = process.env.POLAR_WEBHOOK_SECRET
  if (!secret || !args.id || !args.timestamp || !args.signature) return false

  const ts = Number(args.timestamp)
  if (!Number.isFinite(ts)) return false
  if (Math.abs(Date.now() / 1000 - ts) > TIMESTAMP_TOLERANCE_SECONDS) return false

  // Ключ — байты самого секрета (он у Polar сразу в base64).
  const key = Buffer.from(secret, "base64")
  const computed = createHmac("sha256", key)
    .update(`${args.id}.${args.timestamp}.${args.body}`)
    .digest("base64url")

  // Формат заголовка: "v1,<sig>[ v1,<sig2> ...]" — достаточно одного совпадения.
  const provided = args.signature
    .split(" ")
    .map((s) => (s.includes(",") ? s.slice(s.indexOf(",") + 1) : s))
    .filter(Boolean)
  if (provided.length === 0) return false
  return provided.some((candidate) => {
    const a = Buffer.from(candidate)
    const b = Buffer.from(computed)
    return a.length === b.length && timingSafeEqual(a, b)
  })
}

export const polarModule = new Elysia({ prefix: "/billing/polar", tags: ["billing"] }).post(
  "/webhook",
  async ({ body, headers, set }) => {
    const raw = typeof body === "string" ? body : String(body)
    const ok = verifyPolarSignature({
      id: headers["webhook-id"],
      timestamp: headers["webhook-timestamp"],
      signature: headers["webhook-signature"],
      body: raw,
    })
    if (!ok) {
      set.status = 401
      return { error: "invalid_signature" }
    }

    let event: { type?: string; data?: PolarOrderPayload }
    try {
      event = JSON.parse(raw)
    } catch {
      set.status = 400
      return { error: "invalid_payload" }
    }

    const data = event.data ?? {}
    const orderId = data.id
    if (!orderId) return {}

    if (event.type === "order.paid") {
      await handleOrderPaid(data, orderId)
      return {}
    }

    if (event.type === "refund.created") {
      // У refund-события data.id — id самого возврата, а не заказа; платёж
      // ищем по order_id, иначе PAYMENT_NOT_FOUND и тариф не снимется.
      const refundOrderId = typeof data.order_id === "string" ? data.order_id : ""
      if (!refundOrderId) return {}
      await handleRefund(refundOrderId)
      return {}
    }

    // Остальные события (checkout.*, subscription.*…) не нужны — читаем и аким.
    return {}
  },
  {
    // Подпись считается по ТОЧНОЙ строке тела — читаем его как text и
    // разбираем JSON вручную. Дефолтный json-парсер сериализует объект
    // заново, порядок ключей может съехать, и подпись не сойдётся.
    parse: ["text"],
    body: t.Any(),
  },
)

async function handleOrderPaid(data: PolarOrderPayload, orderId: string) {
  const meta = (data.metadata ?? {}) as Record<string, unknown>
  const workspaceId = typeof meta.workspace_id === "string" ? meta.workspace_id : ""
  const planId = typeof meta.plan_id === "string" ? meta.plan_id : ""
  const monthsRaw = Number(meta.period_months)
  const periodMonths = isBillingPeriod(monthsRaw) ? monthsRaw : 1

  const plan = getPlan(planId)
  if (!plan || !workspaceId || !plan.priceUZS) {
    console.error("[polar] order.paid with unusable metadata", orderId, meta)
    return
  }

  // Идемпотентный реплей: платёж с этим order.id уже проведён.
  const existing = await findPayment("polar", orderId)
  if (existing?.status === "performed") return

  // Если клиент у нас же создавал чекаут в кабинете — отметим сессию
  // использованной (пары план+период+воркспейс может не быть, если чекаут
  // создавали вручную; это не ошибка, каталог Polar сам несёт цену).
  const session = await findPendingCheckoutSession({
    workspaceId,
    planId: plan.id,
    provider: "polar",
  })
  if (session) await consumeCheckoutSession(session.id)

  const payment =
    existing ??
    (await createPayment({
      workspaceId,
      provider: "polar",
      // Суммы в минорных единицах валюты платежа: для polar это центы USD.
      amountTiyin: data.total_amount ?? data.amount ?? 0,
      currency: "USD",
      externalId: orderId,
      planId: plan.id,
      periodMonths,
    }))

  if (payment.status === "cancelled") return
  await confirmPayment(payment.id, plan.id)
}

async function handleRefund(orderId: string) {
  const payment = await findPayment("polar", orderId)
  if (!payment || payment.status === "cancelled") return
  try {
    await transitionPayment(payment.id, "cancelled")
    // Возврат денег — тариф больше не оплачен: снимаем, как у Click.
    await revokeSubscriptionAfterRefund(payment.workspaceId)
  } catch (err) {
    console.error("[polar] refund handling failed", orderId, err)
  }
}
