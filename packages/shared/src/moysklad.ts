/**
 * МойСклад — облачный склад и учёт. Как и BILLZ, нужен нам для одного: агент в
 * разговоре называет цену и остаток товара на эту минуту. Только чтение.
 *
 * Авторизация — токен доступа владельца (`Authorization: Bearer`). Контракт —
 * JSON API 1.2 (https://dev.moysklad.ru/doc/api/remap/1.2/). Что важно знать:
 *  - сервер отвечает только с gzip: без `Accept-Encoding: gzip` — 415;
 *  - деньги приходят в копейках (минимальных единицах валюты);
 *  - цена и остаток берутся одним запросом к отчёту об остатках: связка
 *    «ассортимент + остатки» у МойСклад сейчас переезжает на новую схему,
 *    а отчёт стабилен и сразу отдаёт и то и другое.
 *
 * НЕ ПРОВЕРЕНО на живом аккаунте (на 13.11.2026 его нет): единицы цены
 * продажи и поле валюты по умолчанию взяты из документации и общего правила
 * МойСклад «суммы в копейках». Первая проверка — с настоящим токеном.
 */
import type { BillzProduct } from "./billz"

/** Адрес API. Переопределяется только для стенда — см. BILLZ_API_URL. */
export const MOYSKLAD_API_URL = (
  process.env.MOYSKLAD_API_URL || "https://api.moysklad.ru/api/remap/1.2"
).replace(/\/$/, "")

const TIMEOUT_MS = 10_000
const MAX_QUERY = 100
const DEFAULT_LIMIT = 5

export type MoyskladErrorCode =
  /** Токен не принят: неверный, отозван, или пользователь заблокирован. */
  | "invalid_key"
  /** У пользователя токена нет права смотреть товары и остатки. */
  | "forbidden"
  | "rate_limited"
  | "unavailable"
  | "bad_response"

export class MoyskladError extends Error {
  constructor(
    readonly code: MoyskladErrorCode,
    readonly status?: number,
  ) {
    // Только код: тело ответа может цитировать токен.
    super(`moysklad_${code}`)
    this.name = "MoyskladError"
  }
}

type Deps = { fetch?: typeof fetch }

async function get(path: string, token: string, deps: Deps): Promise<unknown> {
  const doFetch = deps.fetch ?? fetch
  let res: Response
  try {
    res = await doFetch(`${MOYSKLAD_API_URL}${path}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, "Accept-Encoding": "gzip" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new MoyskladError("unavailable")
  }
  if (res.status === 401) throw new MoyskladError("invalid_key", 401)
  if (res.status === 403) throw new MoyskladError("forbidden", 403)
  if (res.status === 429) throw new MoyskladError("rate_limited", 429)
  if (!res.ok) throw new MoyskladError("unavailable", res.status)
  return res.json().catch(() => null)
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)

/**
 * Проверить токен и узнать валюту аккаунта. Валюта нужна, чтобы агент не
 * называл сумы рублями: в отчёте об остатках её нет. Не удалось понять —
 * null, это не отказ: токен рабочий, агент назовёт цену без валюты.
 */
export async function moyskladCheckToken(
  token: string,
  deps: Deps = {},
): Promise<{ currency: string | null }> {
  const body = await get("/entity/currency?limit=100", token, deps)
  const rows = (body as { rows?: unknown } | null)?.rows
  if (!Array.isArray(rows)) return { currency: null }
  const list = rows as Array<{ default?: unknown; isoCode?: unknown; name?: unknown }>
  const main = list.find((c) => c.default === true)
  return { currency: str(main?.isoCode) ?? str(main?.name) }
}

/**
 * Найти товары по названию, коду или артикулу. Возвращает ту же форму, что и
 * BILLZ, — агенту всё равно, какая складская система у магазина. Разбивки по
 * складам в этой версии нет: остаток — доступный по всем складам сразу.
 */
export async function moyskladSearchProducts(
  token: string,
  query: string,
  deps: Deps & { currency: string | null; limit?: number },
): Promise<BillzProduct[]> {
  // «;» и «=» — служебные знаки фильтра МойСклад: из текста клиента их убираем,
  // иначе запросом можно было бы дописать свои условия.
  const search = query.replace(/[;=]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY)
  if (!search) return []

  const params = new URLSearchParams({
    limit: String(deps.limit ?? DEFAULT_LIMIT),
    // Нулевые остатки включаем: «закончился» — это ответ, а не «нет такого товара».
    filter: `search=${search};stockMode=all;quantityMode=all`,
  })
  const body = await get(`/report/stock/all?${params.toString()}`, token, deps)
  const rows = (body as { rows?: unknown } | null)?.rows
  if (!Array.isArray(rows)) throw new MoyskladError("bad_response")

  return (rows as Array<Record<string, unknown>>).map((r) => {
    const salePrice = num(r.salePrice)
    return {
      name: str(r.name) ?? "",
      sku: str(r.article) ?? str(r.code),
      barcode: null,
      brand: null,
      unit: str((r.uom as { name?: unknown } | null | undefined)?.name),
      shops: [
        {
          shop: "",
          // «Доступно» = остаток − резерв: зарезервированное другому не продать.
          stock: num(r.quantity) ?? num(r.stock),
          // Копейки → основные единицы валюты.
          price: salePrice !== null && salePrice > 0 ? salePrice / 100 : null,
          promoPrice: null,
          currency: deps.currency,
        },
      ],
    }
  })
}
