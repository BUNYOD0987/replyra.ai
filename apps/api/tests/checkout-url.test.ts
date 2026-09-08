import { expect, test } from "bun:test"
import { buildCheckoutUrl, isProviderConfigured } from "../src/services/checkout-url"

// Pure unit tests for the provider checkout-URL builder — no DB, no network.
// Guards the two formats that must be exactly right for a real payment to open,
// and the production fail-loud behaviour.

test("payme: base64 hosted-checkout path, amount in tiyin, account fields present", () => {
  const url = buildCheckoutUrl("payme", "pro", "ws-123", 790_000)

  // Must be the hosted checkout with the payload base64-encoded INTO THE PATH,
  // never a query string (a query string never opens the Payme checkout).
  expect(url.startsWith("https://checkout.paycom.uz/")).toBe(true)
  expect(url).not.toContain("?")
  expect(url).not.toContain("test.paycom.uz")

  const encoded = url.slice("https://checkout.paycom.uz/".length)
  const payload = Buffer.from(encoded, "base64").toString("utf8")
  expect(payload).toContain("ac.plan=pro")
  expect(payload).toContain("ac.workspace=ws-123")
  // Amount is tiyin (UZS × 100) — matches the webhook's planPriceTiyin check.
  expect(payload).toContain("a=79000000")
  expect(payload).toContain("m=")
})

test("click: pay-link with amount in UZS (som), return_url, and plan:ws transaction_param", () => {
  const url = buildCheckoutUrl("click", "pro", "ws-123", 790_000)

  expect(url.startsWith("https://my.click.uz/services/pay?")).toBe(true)
  expect(url).not.toContain("test.click.uz")
  const q = new URL(url).searchParams
  expect(q.get("service_id")).toBeTruthy()
  expect(q.get("merchant_id")).toBeTruthy()
  // Click amount is UZS/som (the webhook multiplies ×100), NOT tiyin.
  expect(q.get("amount")).toBe("790000")
  expect(q.get("transaction_param")).toBe("pro:ws-123")
  expect(q.get("return_url")).toBeTruthy()
})

test("production without merchant credentials fails loudly (no silent sandbox link)", () => {
  const savedEnv = process.env.NODE_ENV
  const savedMerchant = process.env.PAYME_MERCHANT_ID
  try {
    process.env.NODE_ENV = "production"
    // delete, а не `= undefined`: присваивание кладёт в process.env СТРОКУ
    // "undefined", и проверяемый код увидит заданную переменную — тест
    // перестанет проверять то, ради чего написан. Правило про производительность
    // здесь неуместно: это три операции в тесте, а не горячий путь.
    // biome-ignore lint/performance/noDelete: единственный способ реально убрать env-переменную
    delete process.env.PAYME_MERCHANT_ID
    expect(() => buildCheckoutUrl("payme", "pro", "ws-123", 790_000)).toThrow()
  } finally {
    // biome-ignore lint/performance/noDelete: восстановление «переменной не было»
    if (savedEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = savedEnv
    // biome-ignore lint/performance/noDelete: восстановление «переменной не было»
    if (savedMerchant === undefined) delete process.env.PAYME_MERCHANT_ID
    else process.env.PAYME_MERCHANT_ID = savedMerchant
  }
})

// Рубильник онлайн-оплаты. Владелец отложил приём картами 08.09.2026: код
// провайдеров остаётся и проверяется этими тестами, но продукт не должен
// показывать кнопку оплаты, пока флаг выключен. Стенд `bun run test` поднимает
// API с PAYMENTS_READY=true — здесь проверяем сам рубильник, а не стенд.
test("без PAYMENTS_READY оплата спрятана у обоих провайдеров", () => {
  const before = process.env.PAYMENTS_READY
  process.env.PAYMENTS_READY = undefined as unknown as string
  // biome-ignore lint/performance/noDelete: тест обязан проверить именно отсутствие переменной
  delete process.env.PAYMENTS_READY
  expect(isProviderConfigured("payme")).toBe(false)
  expect(isProviderConfigured("click")).toBe(false)
  if (before !== undefined) process.env.PAYMENTS_READY = before
})

test("PAYMENTS_READY=true возвращает прежнее поведение", () => {
  const before = process.env.PAYMENTS_READY
  process.env.PAYMENTS_READY = "true"
  // Вне production ключи подменяются заглушкой, поэтому провайдер готов.
  expect(isProviderConfigured("payme")).toBe(true)
  expect(isProviderConfigured("click")).toBe(true)
  if (before === undefined) {
    // biome-ignore lint/performance/noDelete: возвращаем окружение как было
    delete process.env.PAYMENTS_READY
  } else {
    process.env.PAYMENTS_READY = before
  }
})
