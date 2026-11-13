/**
 * 1С:Предприятие — склад в разговоре через стандартный интерфейс OData.
 *
 * У 1С, в отличие от BILLZ и МойСклад, нет общего адреса API: у каждого
 * магазина своя база, которую его администратор публикует на веб-сервере и
 * включает для неё стандартный интерфейс OData. Мы только читаем: справочник
 * «Номенклатура», остатки из регистра накопления и цены из регистра сведений.
 *
 * Названия регистров зависят от конфигурации («Управление торговлей»,
 * «Розница», «УНФ»), поэтому подключение начинается с проб (onecDetect):
 * какой регистр остатков есть в этой базе, как в нём называется количество,
 * есть ли цены и какие в базе виды цен.
 *
 * НЕ ПРОВЕРЕНО на живой базе 1С — на 13.11.2026 её у нас не было. Формат
 * адресов и ответов взят из описания OData-интерфейса платформы и типовых
 * конфигураций. Считать бета-версией до первого подключения настоящей базы.
 *
 * Адрес базы вводит пользователь, поэтому запросы идут через safeFetch (защита
 * от обращений во внутреннюю сеть) и без следования перенаправлениям: иначе
 * логин и пароль 1С ушли бы на адрес, куда нас перенаправили.
 */
import type { BillzProduct } from "./billz"
import { safeFetch } from "./net"

export type OnecErrorCode =
  /** Логин или пароль пользователя 1С не приняты. */
  | "invalid_key"
  /** У пользователя 1С нет прав на чтение через OData. */
  | "forbidden"
  /** Объекта нет в интерфейсе OData этой базы. */
  | "not_found"
  /** Справочник «Номенклатура» не опубликован — без него искать нечего. */
  | "catalog_not_found"
  /** Адрес не подходит: не https, внутренняя сеть, перенаправление. */
  | "bad_address"
  | "unavailable"
  | "bad_response"

export class OnecError extends Error {
  constructor(
    readonly code: OnecErrorCode,
    readonly status?: number,
  ) {
    // Только код: в тексте ошибки сети может оказаться адрес с параметрами.
    super(`onec_${code}`)
    this.name = "OnecError"
  }
}

export type OnecConn = { baseUrl: string; login: string; password: string }

/** Что удалось найти в конкретной базе при подключении. */
export type OnecConfig = {
  /** Регистр остатков и поле количества; null — регистр не найден. */
  stock: { register: string; field: string | null } | null
  /** Регистр цен; null — цен в интерфейсе нет. */
  price: { register: string } | null
}

export type OnecPriceType = { key: string; name: string }

/** Запрос к базе: готовый адрес и заголовки → разобранный JSON. Подменяется в тестах. */
export type OnecFetcher = (url: string, headers: Record<string, string>) => Promise<unknown>

type Deps = { fetcher?: OnecFetcher }

/** Регистры остатков типовых конфигураций — по порядку проверки. */
const STOCK_REGISTERS = ["ТоварыНаСкладах", "СвободныеОстатки", "ЗапасыНаСкладах", "Запасы"]
/** Поля количества в них; остальное (сумма, к отгрузке) — не «в наличии». */
const STOCK_FIELDS = ["ВНаличииBalance", "КоличествоBalance", "СвободныйОстатокBalance"]
const PRICE_REGISTERS = ["ЦеныНоменклатуры", "ЦеныНоменклатуры25"]
const MAX_ITEMS = 3
const BAD_ADDRESS = new Set([
  "invalid_url",
  "unsupported_protocol",
  "blocked_host",
  "dns_no_records",
  "too_many_redirects",
  "redirect_without_location",
])
const MAX_QUERY = 100
/** Слов запроса в фильтре — не больше: дальше идут уже не слова названия. */
const MAX_WORDS = 6

/**
 * Адрес базы → канонический вид без хвоста. Только https: по http логин и
 * пароль пользователя 1С шли бы через интернет открытым текстом.
 */
export function normalizeOnecBaseUrl(raw: string): string | null {
  const text = raw.trim()
  if (!text) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.protocol !== "https:" || url.username || url.password) return null
  const path = url.pathname.replace(/\/odata\/standard\.odata\/?$/i, "").replace(/\/+$/, "")
  if (!path) return null
  return `${url.origin}${path}`
}

const defaultFetcher: OnecFetcher = async (url, headers) => {
  let buf: Uint8Array
  try {
    // 0 переходов: перенаправление означало бы отправку логина и пароля 1С на
    // другой адрес.
    buf = await safeFetch(url, 0, { headers })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ""
    if (msg === "fetch_failed_401") throw new OnecError("invalid_key", 401)
    if (msg === "fetch_failed_403") throw new OnecError("forbidden", 403)
    if (msg === "fetch_failed_404") throw new OnecError("not_found", 404)
    if (/^fetch_failed_\d+$/.test(msg)) throw new OnecError("unavailable", Number(msg.slice(13)))
    // Отказы проверки адреса (см. net.ts): не тот адрес, внутренняя сеть,
    // несуществующее имя, перенаправление. Остальное — сеть или таймаут.
    throw new OnecError(BAD_ADDRESS.has(msg) ? "bad_address" : "unavailable")
  }
  try {
    return JSON.parse(new TextDecoder().decode(buf))
  } catch {
    throw new OnecError("bad_response")
  }
}

function headersFor(conn: OnecConn): Record<string, string> {
  // Логины в 1С часто кириллицей — кодируем как UTF-8.
  const credentials = Buffer.from(`${conn.login}:${conn.password}`, "utf8").toString("base64")
  return { Authorization: `Basic ${credentials}`, Accept: "application/json" }
}

/** Адрес запроса к объекту базы. Кириллица в пути и значениях кодируется. */
function odataUrl(conn: OnecConn, path: string, params: Record<string, string>): string {
  const query = Object.entries({ $format: "json", ...params })
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&")
  return `${conn.baseUrl}/odata/standard.odata/${encodeURI(path)}?${query}`
}

async function rows(
  conn: OnecConn,
  path: string,
  params: Record<string, string>,
  deps: Deps,
): Promise<Array<Record<string, unknown>>> {
  const body = await (deps.fetcher ?? defaultFetcher)(
    odataUrl(conn, path, params),
    headersFor(conn),
  )
  const value = (body as { value?: unknown } | null)?.value
  if (!Array.isArray(value)) throw new OnecError("bad_response")
  return value as Array<Record<string, unknown>>
}

/** Есть ли объект в интерфейсе: его строки или null, если объекта нет. */
async function probe(
  conn: OnecConn,
  path: string,
  params: Record<string, string>,
  deps: Deps,
): Promise<Array<Record<string, unknown>> | null> {
  try {
    return await rows(conn, path, params, deps)
  } catch (e) {
    // «Нет такого объекта» и «ответ не той формы» — это про объект, пробуем
    // следующий. Неверный пароль или недоступная база — про всё подключение.
    if (e instanceof OnecError && (e.code === "not_found" || e.code === "bad_response")) return null
    throw e
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null)
/** 1С отдаёт числа то числом, то строкой — в зависимости от версии и формата. */
function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : Number.NaN
  return Number.isFinite(n) ? n : null
}

function stockField(row: Record<string, unknown> | undefined): string | null {
  if (!row) return null
  const keys = Object.keys(row)
  return (
    STOCK_FIELDS.find((f) => keys.includes(f)) ??
    keys.find((k) => k.endsWith("Balance") && !/^Сумма|Стоимость/.test(k)) ??
    null
  )
}

/**
 * Пробы при подключении: проверяют логин и пароль и выясняют, что в этой базе
 * есть. Справочник товаров обязателен; остатки, цены и виды цен — по
 * возможности: агент называет то, что удалось найти.
 */
export async function onecDetect(
  conn: OnecConn,
  deps: Deps = {},
): Promise<OnecConfig & { priceTypes: OnecPriceType[] }> {
  try {
    await rows(conn, "Catalog_Номенклатура", { $top: "1" }, deps)
  } catch (e) {
    if (e instanceof OnecError && e.code === "not_found")
      throw new OnecError("catalog_not_found", 404)
    throw e
  }

  let stock: OnecConfig["stock"] = null
  for (const register of STOCK_REGISTERS) {
    const found = await probe(conn, `AccumulationRegister_${register}/Balance`, { $top: "1" }, deps)
    if (found) {
      stock = { register, field: stockField(found[0]) }
      break
    }
  }

  let price: OnecConfig["price"] = null
  for (const register of PRICE_REGISTERS) {
    if (await probe(conn, `InformationRegister_${register}/SliceLast`, { $top: "1" }, deps)) {
      price = { register }
      break
    }
  }

  const types = (await probe(conn, "Catalog_ВидыЦен", { $top: "50" }, deps)) ?? []
  const priceTypes = types
    .map((t) => ({ key: str(t.Ref_Key) ?? "", name: str(t.Description) ?? "" }))
    .filter((t) => t.key && t.name)
  return { stock, price, priceTypes }
}

const isGuid = (v: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

/**
 * Найти товары по названию и собрать их остаток и цену. Возвращает ту же
 * форму, что BILLZ и МойСклад. Остаток — сумма по всем складам. Цена — только
 * однозначная: выбранного вида цен, либо единственного в базе; иначе null —
 * назвать розничному клиенту оптовую цену хуже, чем не назвать никакой.
 */
export async function onecSearchProducts(
  conn: OnecConn,
  cfg: OnecConfig & { priceTypeKey: string | null },
  query: string,
  deps: Deps = {},
): Promise<BillzProduct[]> {
  // Каждое слово ищется отдельно, в одном запросе: модель переставляет слова
  // («шёлковый шарф» вместо «Шарф шёлковый»), и поиск фразой целиком товар не
  // находил. Знаки по краям слова — запятые, скобки — к названию не относятся.
  const words = [
    ...new Set(
      query
        .slice(0, MAX_QUERY)
        .split(/\s+/)
        .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
        .filter(Boolean),
    ),
  ].slice(0, MAX_WORDS)
  if (words.length === 0) return []

  // Кавычка в OData удваивается — так текст клиента остаётся текстом и не
  // может дописать к фильтру свои условия.
  const filter = words
    .map((w) => `substringof('${w.replace(/'/g, "''")}', Description)`)
    .join(" and ")
  const found = await rows(
    conn,
    "Catalog_Номенклатура",
    { $top: String(MAX_ITEMS * 3), $filter: filter },
    deps,
  )
  const items = found
    .filter((r) => r.IsFolder !== true && r.DeletionMark !== true && isGuid(str(r.Ref_Key) ?? ""))
    .slice(0, MAX_ITEMS)

  const out: BillzProduct[] = []
  for (const item of items) {
    const key = str(item.Ref_Key) as string
    const byItem = `Номенклатура_Key eq guid'${key}'`

    let stock: number | null = null
    if (cfg.stock) {
      const balance = await rows(
        conn,
        `AccumulationRegister_${cfg.stock.register}/Balance`,
        { $filter: byItem },
        deps,
      )
      const field = cfg.stock.field ?? stockField(balance[0])
      // Нет строк — остатка нет, это ноль, а не «неизвестно».
      stock = field
        ? balance.reduce((sum, r) => sum + (num(r[field]) ?? 0), 0)
        : balance.length === 0
          ? 0
          : null
    }

    let price: number | null = null
    if (cfg.price) {
      const typed = cfg.priceTypeKey && isGuid(cfg.priceTypeKey)
      const prices = await rows(
        conn,
        `InformationRegister_${cfg.price.register}/SliceLast`,
        { $filter: typed ? `${byItem} and ВидЦены_Key eq guid'${cfg.priceTypeKey}'` : byItem },
        deps,
      )
      const kinds = new Set(prices.map((p) => str(p.ВидЦены_Key) ?? ""))
      if (typed || kinds.size === 1) price = num(prices[0]?.Цена)
    }

    out.push({
      name: str(item.Description) ?? "",
      sku: str(item.Артикул),
      barcode: null,
      brand: null,
      unit: null,
      shops: [
        {
          shop: "",
          stock,
          price: price && price > 0 ? price : null,
          promoPrice: null,
          currency: null,
        },
      ],
    })
  }
  return out
}
