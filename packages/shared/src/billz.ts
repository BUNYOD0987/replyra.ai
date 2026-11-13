/**
 * BILLZ — складская и кассовая система, популярная у магазинов Узбекистана.
 *
 * Нам от неё нужно одно: чтобы агент прямо в разговоре называл цену и остаток
 * товара по данным магазина на эту минуту, а не по прайсу, загруженному
 * неделю назад. Поэтому здесь только чтение: вход по ключу интеграции и поиск
 * в каталоге. Ничего в BILLZ мы не меняем — методы записи не вызываются.
 *
 * Ключ интеграции владелец создаёт сам (Настройки → Компания → Ключи
 * интеграции); у роли нового ключа сразу есть право «Просмотр и поиск товаров
 * в каталоге». Ключ — секрет уровня пароля: в логи и тексты ошибок не попадает.
 *
 * Контракт — https://docs.billz.io/openapi.yaml. Хост один и постоянный,
 * поэтому обычный fetch, без SSRF-обвязки: адрес от пользователя не зависит.
 */

/**
 * Адрес API. Переопределяется только для стенда: BILLZ запрещает обращаться к
 * боевому API при отладке без разрешения владельца, поэтому сквозная проверка
 * идёт против локальной подделки. На проде переменная не задаётся.
 */
export const BILLZ_API_URL = (process.env.BILLZ_API_URL || "https://api-admin.billz.ai").replace(
  /\/$/,
  "",
)
/** Статичный идентификатор платформы для интеграций — из спецификации BILLZ. */
export const BILLZ_PLATFORM_ID = "7d4a4c38-dd84-4902-b744-0488b80a4c01"

const TIMEOUT_MS = 10_000
/** Спецификация: строка поиска ограничена по длине. */
const MAX_QUERY = 100
const DEFAULT_LIMIT = 5

export type BillzErrorCode =
  /** Ключ интеграции не принят: неверный, пустой или удалён владельцем. */
  | "invalid_key"
  /** Токен доступа истёк или отозван — нужно войти по ключу заново. */
  | "token_expired"
  /** У роли ключа нет права на чтение каталога. */
  | "forbidden"
  /** Больше двух запросов в секунду на интеграцию. */
  | "rate_limited"
  /** Сеть, таймаут или 5xx: BILLZ сейчас не отвечает. */
  | "unavailable"
  /** Ответ пришёл, но не той формы, что в спецификации. */
  | "bad_response"

export class BillzError extends Error {
  constructor(
    readonly code: BillzErrorCode,
    readonly status?: number,
  ) {
    // Только код: тело ответа BILLZ может цитировать присланный ключ.
    super(`billz_${code}`)
    this.name = "BillzError"
  }
}

export type BillzToken = {
  accessToken: string
  /** Когда токен истечёт, мс с эпохи. Берётся из ответа, а не из «15 суток». */
  expiresAt: number
}

export type BillzShopStock = {
  shop: string
  /** Остаток в этом магазине; null — BILLZ его не прислал. */
  stock: number | null
  /** Розничная цена; null — цены в этом магазине нет. */
  price: number | null
  /** Цена по акции, если она действует. */
  promoPrice: number | null
  currency: string | null
}

export type BillzProduct = {
  name: string
  sku: string | null
  barcode: string | null
  brand: string | null
  /** Единица измерения: «шт», «кг». */
  unit: string | null
  shops: BillzShopStock[]
}

type Deps = { fetch?: typeof fetch; now?: () => number }

async function call(
  url: string,
  init: RequestInit,
  deps: Deps,
): Promise<{ status: number; body: unknown }> {
  const doFetch = deps.fetch ?? fetch
  let res: Response
  try {
    res = await doFetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new BillzError("unavailable")
  }
  const body = await res.json().catch(() => null)
  return { status: res.status, body }
}

/** Обменять ключ интеграции на токен доступа. */
export async function billzLogin(secretKey: string, deps: Deps = {}): Promise<BillzToken> {
  const { status, body } = await call(
    `${BILLZ_API_URL}/v1/auth/login`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "platform-id": BILLZ_PLATFORM_ID },
      body: JSON.stringify({ secret_token: secretKey }),
    },
    deps,
  )
  // Пустой ключ BILLZ отвечает 403, неверный — 400/401: для владельца это одно
  // и то же — «ключ не подошёл».
  if (status === 400 || status === 401 || status === 403)
    throw new BillzError("invalid_key", status)
  if (status === 429) throw new BillzError("rate_limited", status)
  if (status < 200 || status >= 300) throw new BillzError("unavailable", status)

  const data = (body as { data?: { access_token?: unknown; expires_in?: unknown } } | null)?.data
  const accessToken = typeof data?.access_token === "string" ? data.access_token : ""
  const expiresIn = typeof data?.expires_in === "number" ? data.expires_in : 0
  if (!accessToken || expiresIn <= 0) throw new BillzError("bad_response", status)
  return { accessToken, expiresAt: (deps.now ?? Date.now)() + expiresIn * 1000 }
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)

type RawShopValue = { shop_id?: unknown; shop_name?: unknown; active_measurement_value?: unknown }
type RawShopPrice = {
  shop_id?: unknown
  shop_name?: unknown
  retail_price?: unknown
  retail_currency?: unknown
  promo_price?: unknown
}

/** Остатки и цены приходят двумя списками в разрезе магазинов — сводим по магазину. */
function shopsOf(raw: Record<string, unknown>): BillzShopStock[] {
  const values = Array.isArray(raw.shop_measurement_values)
    ? (raw.shop_measurement_values as RawShopValue[])
    : []
  const prices = Array.isArray(raw.shop_prices) ? (raw.shop_prices as RawShopPrice[]) : []
  const byShop = new Map<string, BillzShopStock>()
  const slot = (id: unknown, name: unknown): BillzShopStock => {
    const key = String(id ?? name ?? "")
    let s = byShop.get(key)
    if (!s) {
      s = { shop: str(name) ?? "", stock: null, price: null, promoPrice: null, currency: null }
      byShop.set(key, s)
    }
    return s
  }
  for (const v of values) slot(v.shop_id, v.shop_name).stock = num(v.active_measurement_value)
  for (const p of prices) {
    const s = slot(p.shop_id, p.shop_name)
    s.price = num(p.retail_price)
    // 0 у BILLZ означает «акции нет», а не «бесплатно».
    const promo = num(p.promo_price)
    s.promoPrice = promo && promo > 0 ? promo : null
    s.currency = str(p.retail_currency)
  }
  return [...byShop.values()]
}

/**
 * Найти товары по названию, артикулу или штрихкоду. Поиск у BILLZ — подстрока
 * без учёта регистра. Товары без остатка тоже возвращаются: «закончился» —
 * это ответ клиенту, а не «такого товара нет».
 */
export async function billzSearchProducts(
  accessToken: string,
  query: string,
  deps: Deps & { limit?: number } = {},
): Promise<BillzProduct[]> {
  const search = query.trim().slice(0, MAX_QUERY)
  if (!search) return []

  const url = new URL(`${BILLZ_API_URL}/v2/products`)
  url.searchParams.set("search", search)
  url.searchParams.set("limit", String(deps.limit ?? DEFAULT_LIMIT))
  url.searchParams.set("include_empty_stocks", "true")

  const { status, body } = await call(
    url.toString(),
    { method: "GET", headers: { Authorization: `Bearer ${accessToken}` } },
    deps,
  )
  if (status === 401) throw new BillzError("token_expired", status)
  if (status === 403) throw new BillzError("forbidden", status)
  if (status === 429) throw new BillzError("rate_limited", status)
  if (status < 200 || status >= 300) throw new BillzError("unavailable", status)

  const products = (body as { products?: unknown } | null)?.products
  if (!Array.isArray(products)) throw new BillzError("bad_response", status)
  return (products as Array<Record<string, unknown>>).map((p) => ({
    name: str(p.name) ?? "",
    sku: str(p.sku),
    barcode: str(p.barcode),
    brand: str(p.brand_name),
    unit: str((p.measurement_unit as { short_name?: unknown } | null | undefined)?.short_name),
    shops: shopsOf(p),
  }))
}
