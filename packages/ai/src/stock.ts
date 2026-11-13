import { db, schema } from "@replyra/db"
import {
  BillzError,
  type BillzProduct,
  type BillzToken,
  MoyskladError,
  type OnecConfig,
  OnecError,
  billzLogin,
  billzSearchProducts,
  decryptSecret,
  encryptSecret,
  moyskladSearchProducts,
  onecSearchProducts,
} from "@replyra/shared"
import { and, eq } from "drizzle-orm"
import { type StockAnswer, type StockLookup, totalStock } from "./tools/check-stock"

/**
 * Поиск товара в складской системе воркспейса.
 *
 * Систем две: BILLZ и МойСклад. Агенту всё равно, какая у магазина, — обе
 * отдают товары в одной форме, и инструмент checkStock у них общий.
 *
 * Токен доступа BILLZ выдаёт по ключу на 15
 * суток, а лимит у интеграции — два запроса в секунду: входить на каждое
 * сообщение нельзя. Поэтому токен кэшируется в подключении и обновляется,
 * когда истекает или когда BILLZ перестаёт его принимать.
 */

/** Не ждём последней минуты: токен, которому осталось меньше часа, меняем. */
const REFRESH_MARGIN_MS = 60 * 60 * 1000

type BillzOps = {
  now: () => number
  login: (secretKey: string) => Promise<BillzToken>
  search: (accessToken: string, query: string) => Promise<BillzProduct[]>
  saveToken: (token: BillzToken) => Promise<void>
  /** Ключ больше не принимается или у него отобрали права — видно владельцу. */
  markError: (code: string) => Promise<void>
}

const MIN_WORD = 3
/** Запасных запросов — не больше двух: у интеграции лимит два запроса в секунду. */
const MAX_WORD_TRIES = 2

/**
 * Запасной поиск по отдельным словам.
 *
 * Поиск BILLZ — подстрока, а модель переставляет слова: клиент спросил «шарф
 * шёлковый», в запрос ушло «шёлковый шарф» — и товар «Шарф шёлковый» не
 * находится. Ищем по самым длинным словам запроса (они самые различающие) и
 * оставляем только товары, в которых есть ВСЕ слова: иначе на «шёлковый шарф»
 * агент назвал бы цену шерстяного.
 */
async function searchByWords(
  query: string,
  search: (q: string) => Promise<BillzProduct[]>,
): Promise<BillzProduct[]> {
  const words = [...new Set(query.toLowerCase().split(/[^\p{L}\p{N}]+/u))].filter(
    (w) => w.length >= MIN_WORD,
  )
  if (words.length < 2) return []
  const hasAll = (p: BillzProduct) => {
    const hay = `${p.name} ${p.sku ?? ""} ${p.brand ?? ""}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  }
  const byLength = [...words].sort((a, b) => b.length - a.length)
  for (const word of byLength.slice(0, MAX_WORD_TRIES)) {
    const matched = (await search(word)).filter(hasAll)
    if (matched.length > 0) return matched
  }
  return []
}

/**
 * Логика одного поиска: взять живой токен или войти, найти, при отозванном
 * токене войти заново и повторить один раз. Ничего не бросает: склад — это
 * дополнение к ответу агента, а не условие ответа.
 */
export function makeBillzLookup(
  conn: { secretKey: string; accessToken: string | null; expiresAt: number | null },
  ops: BillzOps,
): StockLookup {
  let token = conn.accessToken
  let expiresAt = conn.expiresAt ?? 0

  const signIn = async (): Promise<string> => {
    const fresh = await ops.login(conn.secretKey)
    token = fresh.accessToken
    expiresAt = fresh.expiresAt
    // Не сохранился — не страшно: следующий поиск войдёт ещё раз.
    await ops.saveToken(fresh).catch(() => {})
    return fresh.accessToken
  }

  // Поиск с одним повторным входом: BILLZ мог отозвать токен раньше срока
  // (ключ перевыпустили, роль меняли). Один вход и одна попытка — не цикл.
  const search = async (query: string): Promise<BillzProduct[]> => {
    const live = token && expiresAt - ops.now() > REFRESH_MARGIN_MS ? token : await signIn()
    try {
      return await ops.search(live, query)
    } catch (e) {
      if (!(e instanceof BillzError) || e.code !== "token_expired") throw e
      return ops.search(await signIn(), query)
    }
  }

  return async (query) => {
    try {
      const found = await search(query)
      if (found.length > 0) return { ok: true, products: found }
      return { ok: true, products: await searchByWords(query, search) }
    } catch (e) {
      const code = e instanceof BillzError ? e.code : "unavailable"
      // Ключ не подошёл или прав нет — это не пройдёт само, владелец должен
      // увидеть причину в кабинете. Сеть и частота — пройдут, статус не трогаем.
      if (code === "invalid_key" || code === "forbidden") await ops.markError(code).catch(() => {})
      return { ok: false, code }
    }
  }
}

type DirectOps = {
  search: (query: string) => Promise<BillzProduct[]>
  /** Доступ больше не принимается или прав нет — видно владельцу в кабинете. */
  markError: (code: string) => Promise<void>
}

/**
 * Поиск в системе с постоянным доступом (МойСклад — токен, 1С — логин и
 * пароль): нашли — вернули; доступ отозвали или отобрали права — пометили
 * подключение, чтобы владелец увидел причину. Ничего не бросает.
 */
function makeDirectLookup(
  ops: DirectOps,
  codeOf: (e: unknown) => string,
  opts: { wordFallback: boolean },
): StockLookup {
  return async (query) => {
    try {
      const found = await ops.search(query)
      if (found.length > 0 || !opts.wordFallback) return { ok: true, products: found }
      return { ok: true, products: await searchByWords(query, ops.search) }
    } catch (e) {
      const code = codeOf(e)
      if (code === "invalid_key" || code === "forbidden") await ops.markError(code).catch(() => {})
      return { ok: false, code }
    }
  }
}

/** Поиск в МойСклад: один запрос на поиск, поэтому запасной поиск по словам уместен. */
export function makeMoyskladLookup(ops: DirectOps): StockLookup {
  return makeDirectLookup(ops, (e) => (e instanceof MoyskladError ? e.code : "unavailable"), {
    wordFallback: true,
  })
}

/**
 * Поиск в базе 1С. Запасной поиск по словам не нужен: клиент 1С сам ищет
 * каждое слово запроса отдельно, одним запросом. А повторять поиск трижды на
 * «не найдено» значило бы нагружать чужой сервер — один поиск это до семи
 * запросов к базе магазина.
 */
export function makeOnecLookup(ops: DirectOps): StockLookup {
  return makeDirectLookup(ops, (e) => (e instanceof OnecError ? e.code : "unavailable"), {
    wordFallback: false,
  })
}

async function billzLookupFor(workspaceId: string): Promise<StockLookup | null> {
  const [conn] = await db
    .select()
    .from(schema.billzConnections)
    .where(
      and(
        eq(schema.billzConnections.workspaceId, workspaceId),
        eq(schema.billzConnections.status, "active"),
      ),
    )
    .limit(1)
  if (!conn) return null

  const patch = (values: Partial<typeof schema.billzConnections.$inferInsert>) =>
    db
      .update(schema.billzConnections)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(schema.billzConnections.id, conn.id))
      .then(() => {})

  return makeBillzLookup(
    {
      secretKey: decryptSecret(conn.secretKeyEncrypted),
      accessToken: conn.accessTokenEncrypted ? decryptSecret(conn.accessTokenEncrypted) : null,
      expiresAt: conn.tokenExpiresAt?.getTime() ?? null,
    },
    {
      now: Date.now,
      login: (key) => billzLogin(key),
      search: (token, query) => billzSearchProducts(token, query),
      saveToken: (t) =>
        patch({
          accessTokenEncrypted: encryptSecret(t.accessToken),
          tokenExpiresAt: new Date(t.expiresAt),
        }),
      markError: (code) => patch({ status: "error", lastError: code, accessTokenEncrypted: null }),
    },
  )
}

async function moyskladLookupFor(workspaceId: string): Promise<StockLookup | null> {
  const [conn] = await db
    .select()
    .from(schema.moyskladConnections)
    .where(
      and(
        eq(schema.moyskladConnections.workspaceId, workspaceId),
        eq(schema.moyskladConnections.status, "active"),
      ),
    )
    .limit(1)
  if (!conn) return null

  const token = decryptSecret(conn.tokenEncrypted)
  return makeMoyskladLookup({
    search: (query) => moyskladSearchProducts(token, query, { currency: conn.currency }),
    markError: (code) =>
      db
        .update(schema.moyskladConnections)
        .set({ status: "error", lastError: code, updatedAt: new Date() })
        .where(eq(schema.moyskladConnections.id, conn.id))
        .then(() => {}),
  })
}

async function onecLookupFor(workspaceId: string): Promise<StockLookup | null> {
  const [conn] = await db
    .select()
    .from(schema.onecConnections)
    .where(
      and(
        eq(schema.onecConnections.workspaceId, workspaceId),
        eq(schema.onecConnections.status, "active"),
      ),
    )
    .limit(1)
  if (!conn) return null

  let config: OnecConfig
  try {
    config = JSON.parse(conn.configJson) as OnecConfig
  } catch {
    return null
  }
  const access = {
    baseUrl: conn.baseUrl,
    login: conn.login,
    password: decryptSecret(conn.passwordEncrypted),
  }
  return makeOnecLookup({
    search: (query) =>
      onecSearchProducts(access, { ...config, priceTypeKey: conn.priceTypeKey }, query),
    markError: (code) =>
      db
        .update(schema.onecConnections)
        .set({ status: "error", lastError: code, updatedAt: new Date() })
        .where(eq(schema.onecConnections.id, conn.id))
        .then(() => {}),
  })
}

/* ── Журнал проверок ───────────────────────────────────────────── */

export type StockProvider = "billz" | "moysklad" | "onec"

/** Запись журнала без служебных полей — то, что известно из одного ответа склада. */
export type LookupSummary = {
  outcome: "found" | "not_found" | "error"
  errorCode: string | null
  foundCount: number
  topName: string | null
  topStock: number | null
  topPrice: number | null
  topCurrency: string | null
  availability: "in" | "out" | "unknown" | null
}

/**
 * Что записать в журнал об одном ответе склада.
 *
 * «Нет в наличии» — только когда остаток ИЗВЕСТЕН и равен нулю у всех
 * найденных товаров. Неизвестный остаток (у базы 1С может не быть регистра
 * остатков) — это unknown, а не out: иначе страница «Склад» показывала бы
 * «спрашивали, а его нет» про товар, который лежит на полке.
 */
export function summarizeLookup(answer: StockAnswer): LookupSummary {
  const empty = { topName: null, topStock: null, topPrice: null, topCurrency: null }
  if (!answer.ok) {
    return {
      outcome: "error",
      errorCode: answer.code ?? "unavailable",
      foundCount: 0,
      ...empty,
      availability: null,
    }
  }
  const top = answer.products[0]
  if (!top) {
    return { outcome: "not_found", errorCode: null, foundCount: 0, ...empty, availability: null }
  }
  const totals = answer.products.map(totalStock)
  // Цена первого товара: первая названная магазином, акционная важнее обычной —
  // именно её агент и назовёт клиенту.
  const priced = top.shops.find((s) => (s.promoPrice ?? s.price) !== null)
  return {
    outcome: "found",
    errorCode: null,
    foundCount: answer.products.length,
    topName: top.name.slice(0, 300),
    topStock: totals[0] ?? null,
    topPrice: priced ? (priced.promoPrice ?? priced.price) : null,
    topCurrency: priced?.currency ?? null,
    availability: totals.some((n) => n !== null && n > 0)
      ? "in"
      : totals.every((n) => n === 0)
        ? "out"
        : "unknown",
  }
}

type LookupLogEntry = LookupSummary & {
  workspaceId: string
  provider: StockProvider
  query: string
  durationMs: number
  sandbox: boolean
}

const saveLookup = (entry: LookupLogEntry): Promise<void> =>
  db
    .insert(schema.stockLookups)
    .values(entry)
    .then(() => {})

/**
 * Обернуть поиск записью в журнал.
 *
 * Журнал — не условие ответа: запись не ждём и её сбой глотаем. Клиент не
 * должен ждать ответа дольше и тем более остаться без него из-за того, что
 * не записалась строка статистики.
 */
export function withLookupLog(
  lookup: StockLookup,
  meta: { workspaceId: string; provider: StockProvider; sandbox: boolean },
  save: (entry: LookupLogEntry) => Promise<void> = saveLookup,
  now: () => number = Date.now,
): StockLookup {
  return async (query) => {
    const started = now()
    const answer = await lookup(query)
    void Promise.resolve()
      .then(() =>
        save({
          ...meta,
          query: query.trim().slice(0, 200),
          ...summarizeLookup(answer),
          durationMs: Math.max(0, Math.round(now() - started)),
        }),
      )
      .catch(() => {})
    return answer
  }
}

/**
 * Поиск для воркспейса или null, если склад не подключён. Вызывается на
 * каждый ответ агента — это запросы по уникальному индексу. Подключено
 * несколько систем (так быть не должно, но запретить нечем) — берётся первая
 * по порядку: BILLZ, МойСклад, 1С.
 *
 * Каждая проверка пишется в журнал (stock_lookups) — по нему страница «Склад»
 * показывает здоровье подключения и спрос. `sandbox` — проверка владельца из
 * песочницы: в спрос клиентов она не идёт.
 */
export async function getStockLookup(
  workspaceId: string,
  opts: { sandbox?: boolean } = {},
): Promise<StockLookup | null> {
  const sandbox = opts.sandbox ?? false
  const providers: [StockProvider, (id: string) => Promise<StockLookup | null>][] = [
    ["billz", billzLookupFor],
    ["moysklad", moyskladLookupFor],
    ["onec", onecLookupFor],
  ]
  for (const [provider, lookupFor] of providers) {
    const lookup = await lookupFor(workspaceId)
    if (lookup) return withLookupLog(lookup, { workspaceId, provider, sandbox })
  }
  return null
}
