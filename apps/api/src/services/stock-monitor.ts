import { db, schema } from "@replyra/db"
import { eq, sql } from "drizzle-orm"

/**
 * Сводка для страницы «Склад»: отвечает ли складская система и что о товарах
 * спрашивают клиенты. Всё считается по журналу проверок (stock_lookups) —
 * его пишет агент на каждый вопрос о товаре (см. @replyra/ai, stock.ts).
 *
 * Два правила, на которых держится честность цифр:
 *  - здоровье подключения смотрит на ВСЕ проверки, включая песочницу: если
 *    владелец сам проверил и склад ответил — подключение живо;
 *  - спрос (итоги, «что спрашивают», «нет в наличии», «не нашли») считает
 *    только клиентов: пять проверок владельца — не пять покупателей.
 */

export const STOCK_WINDOWS = [7, 30, 90] as const
export type StockWindow = (typeof STOCK_WINDOWS)[number]

export function parseStockWindow(raw: string | undefined): StockWindow {
  const n = Number(raw)
  return (STOCK_WINDOWS as readonly number[]).includes(n) ? (n as StockWindow) : 30
}

/** Остаток, с которого товар считается «заканчивается». */
export const LOW_STOCK_MAX = 3
const LIST_LIMIT = 8
const RECENT_LIMIT = 12

export type StockProvider = "billz" | "moysklad" | "onec"

export type StockConnection = {
  provider: StockProvider
  /** active | error — error ставится, когда система перестала принимать доступ. */
  status: string
  lastError: string | null
  connectedAt: string
}

/**
 * Состояние подключения одним словом — его показывает плашка вверху страницы.
 *  - disconnected: склад не подключён;
 *  - broken: доступ больше не принимается (ключ отозван, прав нет) — само не пройдёт;
 *  - failing: последняя проверка не удалась (сеть, лимит) — может пройти само;
 *  - idle: подключён, но о товарах ещё никто не спрашивал;
 *  - ok: последняя проверка прошла.
 */
export type StockHealthState = "disconnected" | "broken" | "failing" | "idle" | "ok"

export type StockOverview = {
  days: StockWindow
  connections: StockConnection[]
  health: {
    state: StockHealthState
    lastOkAt: string | null
    lastErrorAt: string | null
    lastErrorCode: string | null
    checks24h: number
    errors24h: number
  }
  totals: {
    checks: number
    found: number
    notFound: number
    errors: number
    outOfStock: number
    /** Среднее время ответа склада, мс; null — успешных проверок не было. */
    avgMs: number | null
  }
  trend: { day: string; checks: number; errors: number }[]
  topProducts: {
    name: string
    checks: number
    stock: number | null
    price: number | null
    currency: string | null
    lastAt: string
  }[]
  outOfStock: { name: string; checks: number; lastAt: string }[]
  lowStock: { name: string; stock: number; lastAt: string }[]
  notFound: { query: string; checks: number; lastAt: string }[]
  recent: {
    at: string
    query: string
    outcome: string
    errorCode: string | null
    name: string | null
    stock: number | null
    price: number | null
    currency: string | null
    availability: string | null
    sandbox: boolean
  }[]
}

/** Время из сырого запроса приходит то датой, то строкой — отдаём всегда ISO. */
function iso(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const d = v instanceof Date ? v : new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

/** Подключённые складские системы — в том порядке, в каком их берёт агент. */
export async function getStockConnections(workspaceId: string): Promise<StockConnection[]> {
  const b = schema.billzConnections
  const m = schema.moyskladConnections
  const o = schema.onecConnections
  const [billz, moysklad, onec] = await Promise.all([
    db
      .select({ status: b.status, lastError: b.lastError, connectedAt: b.createdAt })
      .from(b)
      .where(eq(b.workspaceId, workspaceId))
      .limit(1),
    db
      .select({ status: m.status, lastError: m.lastError, connectedAt: m.createdAt })
      .from(m)
      .where(eq(m.workspaceId, workspaceId))
      .limit(1),
    db
      .select({ status: o.status, lastError: o.lastError, connectedAt: o.createdAt })
      .from(o)
      .where(eq(o.workspaceId, workspaceId))
      .limit(1),
  ])
  const found: [StockProvider, (typeof billz)[number] | undefined][] = [
    ["billz", billz[0]],
    ["moysklad", moysklad[0]],
    ["onec", onec[0]],
  ]
  return found.flatMap(([provider, row]) =>
    row ? [{ provider, ...row, connectedAt: row.connectedAt.toISOString() }] : [],
  )
}

/** Состояние по подключениям и последним проверкам. Чистая — проверяется тестом. */
export function stockHealthState(args: {
  connections: Pick<StockConnection, "status">[]
  lastOkAt: string | null
  lastErrorAt: string | null
}): StockHealthState {
  if (args.connections.length === 0) return "disconnected"
  // Агент берёт первое АКТИВНОЕ подключение. Нет ни одного — склад для него
  // не существует, хотя карточка в кабинете есть.
  if (!args.connections.some((c) => c.status === "active")) return "broken"
  if (!args.lastOkAt && !args.lastErrorAt) return "idle"
  if (args.lastErrorAt && (!args.lastOkAt || args.lastErrorAt > args.lastOkAt)) return "failing"
  return "ok"
}

export async function getStockOverview(
  workspaceId: string,
  days: StockWindow,
): Promise<StockOverview> {
  // Окно — по дням Ташкента, как на «Аналитике»: итоги обязаны сходиться с
  // суммой столбиков графика, а не расходиться на вечерние проверки.
  const windowStart = sql`((now() at time zone 'Asia/Tashkent') - (${days - 1} || ' days')::interval)::date`
  const inWindow = sql`workspace_id = ${workspaceId} and sandbox = false
    and (created_at at time zone 'Asia/Tashkent')::date >= ${windowStart}`

  const [connections, healthRows, totalRows, trendRows, productRows, notFoundRows, recentRows] =
    await Promise.all([
      getStockConnections(workspaceId),
      db.execute(sql`
        select
          max(created_at) filter (where outcome <> 'error') as last_ok_at,
          max(created_at) filter (where outcome = 'error') as last_error_at,
          (array_agg(error_code order by created_at desc)
             filter (where outcome = 'error'))[1] as last_error_code,
          count(*) filter (where created_at >= now() - interval '24 hours')::int as checks_24h,
          count(*) filter (where created_at >= now() - interval '24 hours'
                             and outcome = 'error')::int as errors_24h
        from stock_lookups
        where workspace_id = ${workspaceId}
      `),
      db.execute(sql`
        select
          count(*)::int as checks,
          count(*) filter (where outcome = 'found')::int as found,
          count(*) filter (where outcome = 'not_found')::int as not_found,
          count(*) filter (where outcome = 'error')::int as errors,
          count(*) filter (where availability = 'out')::int as out_of_stock,
          round(avg(duration_ms) filter (where outcome <> 'error'))::int as avg_ms
        from stock_lookups
        where ${inWindow}
      `),
      db.execute(sql`
        select to_char(d.day, 'YYYY-MM-DD') as day,
               count(l.id)::int as checks,
               count(l.id) filter (where l.outcome = 'error')::int as errors
        from generate_series(${windowStart}, (now() at time zone 'Asia/Tashkent')::date, '1 day') as d(day)
        left join stock_lookups l
          on l.workspace_id = ${workspaceId}
         and l.sandbox = false
         and (l.created_at at time zone 'Asia/Tashkent')::date = d.day
        group by d.day
        order by d.day
      `),
      // По товару: сколько раз спрашивали и что склад сказал В ПОСЛЕДНИЙ раз.
      // Из одной выборки получаются три списка — «чаще всего», «нет в
      // наличии», «заканчивается»: у них один и тот же «последний ответ».
      db.execute(sql`
        select top_name as name,
               count(*)::int as checks,
               count(*) filter (where availability = 'out')::int as out_checks,
               max(created_at) as last_at,
               (array_agg(top_stock order by created_at desc))[1] as stock,
               (array_agg(top_price order by created_at desc))[1] as price,
               (array_agg(top_currency order by created_at desc))[1] as currency,
               (array_agg(availability order by created_at desc))[1] as availability
        from stock_lookups
        where ${inWindow} and outcome = 'found' and top_name is not null
        group by top_name
        order by checks desc, last_at desc
        limit 500
      `),
      db.execute(sql`
        select (array_agg(query order by created_at desc))[1] as query,
               count(*)::int as checks,
               max(created_at) as last_at
        from stock_lookups
        where ${inWindow} and outcome = 'not_found'
        group by lower(query)
        order by checks desc, last_at desc
        limit ${LIST_LIMIT}
      `),
      db.execute(sql`
        select created_at, query, outcome, error_code, top_name, top_stock, top_price,
               top_currency, availability, sandbox
        from stock_lookups
        where workspace_id = ${workspaceId}
        order by created_at desc
        limit ${RECENT_LIMIT}
      `),
    ])

  const h = (healthRows as unknown as Record<string, unknown>[])[0] ?? {}
  const lastOkAt = iso(h.last_ok_at)
  const lastErrorAt = iso(h.last_error_at)
  const t = (totalRows as unknown as Record<string, unknown>[])[0] ?? {}

  type Product = {
    name: string
    checks: number
    out_checks: number
    last_at: unknown
    stock: unknown
    price: unknown
    currency: string | null
    availability: string | null
  }
  const products = productRows as unknown as Product[]

  return {
    days,
    connections,
    health: {
      state: stockHealthState({ connections, lastOkAt, lastErrorAt }),
      lastOkAt,
      lastErrorAt,
      lastErrorCode: (h.last_error_code as string | null) ?? null,
      checks24h: Number(h.checks_24h ?? 0),
      errors24h: Number(h.errors_24h ?? 0),
    },
    totals: {
      checks: Number(t.checks ?? 0),
      found: Number(t.found ?? 0),
      notFound: Number(t.not_found ?? 0),
      errors: Number(t.errors ?? 0),
      outOfStock: Number(t.out_of_stock ?? 0),
      avgMs: num(t.avg_ms),
    },
    trend: (trendRows as unknown as { day: string; checks: number; errors: number }[]).map((r) => ({
      day: r.day,
      checks: Number(r.checks),
      errors: Number(r.errors),
    })),
    topProducts: products.slice(0, LIST_LIMIT).map((p) => ({
      name: p.name,
      checks: Number(p.checks),
      stock: num(p.stock),
      price: num(p.price),
      currency: p.currency,
      lastAt: iso(p.last_at) ?? "",
    })),
    // Только то, чего нет СЕЙЧАС: товар, который с тех пор завезли, владельцу
    // уже не надо заказывать — в списке он был бы ложной тревогой.
    outOfStock: products
      .filter((p) => p.availability === "out")
      .sort((a, b) => Number(b.out_checks) - Number(a.out_checks))
      .slice(0, LIST_LIMIT)
      .map((p) => ({ name: p.name, checks: Number(p.out_checks), lastAt: iso(p.last_at) ?? "" })),
    lowStock: products
      .flatMap((p) => {
        const stock = num(p.stock)
        return stock !== null && stock > 0 && stock <= LOW_STOCK_MAX
          ? [{ name: p.name, stock, lastAt: iso(p.last_at) ?? "" }]
          : []
      })
      .sort((a, b) => a.stock - b.stock)
      .slice(0, LIST_LIMIT),
    notFound: (
      notFoundRows as unknown as { query: string; checks: number; last_at: unknown }[]
    ).map((r) => ({ query: r.query, checks: Number(r.checks), lastAt: iso(r.last_at) ?? "" })),
    recent: (recentRows as unknown as Record<string, unknown>[]).map((r) => ({
      at: iso(r.created_at) ?? "",
      query: String(r.query),
      outcome: String(r.outcome),
      errorCode: (r.error_code as string | null) ?? null,
      name: (r.top_name as string | null) ?? null,
      stock: num(r.top_stock),
      price: num(r.top_price),
      currency: (r.top_currency as string | null) ?? null,
      availability: (r.availability as string | null) ?? null,
      sandbox: Boolean(r.sandbox),
    })),
  }
}
