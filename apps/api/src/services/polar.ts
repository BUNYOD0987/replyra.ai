/**
 * Polar (merchant of record) — приём карт Visa/MC, Apple Pay и Google Pay.
 *
 * Роль в системе та же, что у Click и Payme: клиент выбирает тариф и период
 * в кабинете, мы создаём чекаут и отдаём ссылку, подтверждение приходит
 * вебхуком (см. modules/billing/polar.ts). Отличия:
 *
 *  - Чекаут создаётся сервер-ту-сервер: POST https://api.polar.sh/v1/checkouts
 *    с product_price_id из POLAR_PRICE_IDS и metadata (workspace, план, период).
 *    Метадата — единственный способ узнать, КТО платит: вебхук подписан, но
 *    сам по себе не знает воркспейс.
 *  - Цена живёт в продукте Polar (USD), а не в запросе: 9 продуктов
 *    (Lite/Pro/Business × 1/3/12 мес) создаются в дашборде, их price_id
 *    вписываются в POLAR_PRICE_IDS. Подменить сумму в чекауте нельзя —
 *    это и есть защита от накрутки.
 *  - Покупка разовая, не автоподписка: как Click/Payme, платеж продлевает
 *    periodEnd на N месяцев. Рекуррентные подписки Polar не используем.
 *  - Суммы храним в центах USD (currency "USD"), НЕ в тийинах — schema.payments
 *    хранит валюту отдельным полем, поле amount теперь «в минорных единицах
 *    валюты платежа».
 */
import type { BillingPeriodMonths, PlanId } from "@replyra/shared"

const POLAR_API_BASE = process.env.POLAR_API_URL ?? "https://api.polar.sh"

export type PolarPriceIds = Record<string, string> // "planId:months" → price_id

/** Разобрать POLAR_PRICE_IDS (JSON) в карту «план:период» → price_id. */
export function polarPriceIds(raw: string | undefined): PolarPriceIds {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: PolarPriceIds = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.trim()) out[key] = value.trim()
    }
    return out
  } catch (err) {
    console.error("[polar] POLAR_PRICE_IDS is not valid JSON", err)
    return {}
  }
}

/** Готов ли Polar принимать деньги прямо сейчас (флаг для кабинета). */
export function isPolarConfigured(): boolean {
  // Polar не гейтится общим PAYMENTS_READY (тот решает судьбу Click/Payme):
  // свой ключ и свой секрет вебхука — свой рубильник. В dev токен может быть
  // заглушкой "test", как у остальных провайдеров в requireCred.
  if (process.env.NODE_ENV !== "production") return true
  return Boolean(process.env.POLAR_ACCESS_TOKEN && process.env.POLAR_WEBHOOK_SECRET)
}

/**
 * Создать чекаут Polar и вернуть ссылку на его хостед-страницу.
 * Бросает TextError-подобные строки (см. вызов в billing/index.ts):
 *   polar_not_configured — нет токена или price_id для этой пары план+период.
 */
export async function createPolarCheckout(args: {
  planId: PlanId
  periodMonths: BillingPeriodMonths
  workspaceId: string
  customerEmail?: string | null
}): Promise<string> {
  const token = process.env.POLAR_ACCESS_TOKEN
  const priceId = polarPriceIds(process.env.POLAR_PRICE_IDS)[`${args.planId}:${args.periodMonths}`]
  if (!token || !priceId) throw new Error("polar_not_configured")

  const body: Record<string, unknown> = {
    product_price_id: priceId,
    metadata: {
      workspace_id: args.workspaceId,
      plan_id: args.planId,
      period_months: args.periodMonths,
    },
    // Возврат в кабинет после оплаты; страница сама перезагрузит подписку.
    success_url: `${process.env.WEB_URL ?? "http://localhost:3000"}/app/billing?paid=polar`,
    allow_discount_codes: false,
  }
  if (args.customerEmail) body.customer_email = args.customerEmail

  const res = await fetch(`${POLAR_API_BASE}/v1/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    console.error("[polar] checkout create failed", res.status, text)
    throw new Error(`polar_api_error:${res.status}`)
  }
  const checkout = (await res.json()) as { url?: string; id?: string }
  if (!checkout.url) throw new Error("polar_api_error:no_url")
  return checkout.url
}
