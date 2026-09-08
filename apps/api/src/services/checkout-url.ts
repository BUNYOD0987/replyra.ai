/**
 * Build a provider-specific hosted-checkout URL for redirect.
 *
 * Payme: the hosted checkout is `https://checkout.paycom.uz/<base64>`, where the
 * base64 payload is `m=<merchant>;ac.plan=<plan>;ac.workspace=<ws>;a=<tiyin>;c=<return>`
 * — encoded INTO THE PATH, not a query string (a query string never opens the
 * Payme checkout). Amount is in tiyin (UZS×100), matching the webhook's
 * `planPriceTiyin` check and the `account.plan` / `account.workspace` fields the
 * parser reads (see modules/billing/payme.ts).
 *
 * Click: SHOP-API pay-link `https://my.click.uz/services/pay?service_id=..&
 * merchant_id=..&amount=<UZS>&transaction_param=<plan:ws>&return_url=..`. The
 * amount is in UZS/som — the webhook does `Number(amount) * 100` — NOT tiyin;
 * `transaction_param` becomes `merchant_trans_id`, split on ":" (see click.ts).
 *
 * Production fails loudly when merchant credentials are missing, instead of
 * emitting a sandbox `test.*` link that looks like checkout but can never
 * collect money.
 */
export function buildCheckoutUrl(
  provider: "payme" | "click",
  planId: string,
  workspaceId: string,
  amountUZS: number,
): string {
  const returnUrl = `${process.env.WEB_URL ?? "http://localhost:3000"}/app/billing`

  if (provider === "payme") {
    const merchantId = requireCred(process.env.PAYME_MERCHANT_ID, "PAYME_MERCHANT_ID")
    const base = process.env.PAYME_CHECKOUT_URL ?? "https://checkout.paycom.uz"
    const amountTiyin = amountUZS * 100
    const payload = `m=${merchantId};ac.plan=${planId};ac.workspace=${workspaceId};a=${amountTiyin};c=${returnUrl}`
    return `${base}/${Buffer.from(payload).toString("base64")}`
  }

  const serviceId = requireCred(process.env.CLICK_SERVICE_ID, "CLICK_SERVICE_ID")
  const merchantId = requireCred(process.env.CLICK_MERCHANT_USER_ID, "CLICK_MERCHANT_USER_ID")
  const base = process.env.CLICK_BASE_URL ?? "https://my.click.uz"
  const q = new URLSearchParams({
    service_id: serviceId,
    merchant_id: merchantId,
    // Click amount is UZS/som (webhook multiplies ×100), NOT tiyin.
    amount: String(amountUZS),
    // merchant_trans_id carries the composite "planId:workspaceId".
    transaction_param: `${planId}:${workspaceId}`,
    return_url: returnUrl,
  })
  return `${base}/services/pay?${q.toString()}`
}

/**
 * Готов ли провайдер принимать деньги ПРЯМО СЕЙЧАС.
 *
 * Нужно, чтобы кабинет не показывал кнопки «Payme» и «Click», пока мерчант-ключей
 * нет. Раньше кнопки стояли всегда: человек выбирал тариф, жал «Payme», ждал
 * спиннер и получал ошибку — упирался в тупик там, где мы заранее знали, что
 * оплата не пройдёт. Код оплаты при этом остаётся на месте целиком: как только
 * ключи появятся в окружении, кнопки вернутся сами, без единой правки.
 *
 * Условие зеркалит requireCred ниже — вне production он подставляет заглушку
 * "test", поэтому там провайдер считается готовым и локальная разработка с
 * тестами не меняется.
 */
export function isProviderConfigured(provider: "payme" | "click"): boolean {
  // Рубильник всей онлайн-оплаты. Владелец решил 08.09.2026, что приём картами
  // откладывается: ключи будут не скоро, а продукт до тех пор не должен даже
  // намекать на оплату кнопкой. Код провайдеров цел и покрыт тестами — вернуть
  // оплату значит поставить PAYMENTS_READY=true, а не писать её заново.
  // Тот же приём, что с Instagram и WhatsApp (NEXT_PUBLIC_META_CHANNELS_READY).
  if (process.env.PAYMENTS_READY !== "true") return false
  if (process.env.NODE_ENV !== "production") return true
  return provider === "payme"
    ? Boolean(process.env.PAYME_MERCHANT_ID)
    : Boolean(process.env.CLICK_SERVICE_ID && process.env.CLICK_MERCHANT_USER_ID)
}

/**
 * A merchant credential. In production a missing value is fatal — never emit a
 * sandbox link that looks like a real checkout but cannot take money. In dev it
 * falls back to a "test" placeholder so local flows still build a URL.
 */
function requireCred(value: string | undefined, name: string): string {
  if (value) return value
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${name} is not set — cannot build a real checkout URL in production`)
  }
  return "test"
}
