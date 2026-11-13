import { db, schema } from "@replyra/db"
import {
  type OnecConfig,
  type OnecConn,
  OnecError,
  type OnecErrorCode,
  type OnecPriceType,
  encryptSecret,
  normalizeOnecBaseUrl,
  onecDetect,
} from "@replyra/shared"
import { eq } from "drizzle-orm"

/**
 * Подключение базы 1С к воркспейсу (стандартный интерфейс OData). Третья
 * складская система рядом с BILLZ и МойСклад, и самая непохожая: адрес у
 * каждого магазина свой, а названия регистров зависят от конфигурации —
 * поэтому при подключении базу сначала «ощупывают» (onecDetect).
 */

export type OnecStatus =
  | { connected: false }
  | {
      connected: true
      status: string
      lastError: string | null
      connectedAt: Date
      baseUrl: string
      login: string
      /** Нашёлся ли в базе регистр остатков и регистр цен. */
      hasStock: boolean
      hasPrice: boolean
      priceTypes: OnecPriceType[]
      priceTypeKey: string | null
    }

function parse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

/** Что показать в кабинете. Пароль отсюда не уходит. */
export async function getOnecStatus(workspaceId: string): Promise<OnecStatus> {
  const [row] = await db
    .select()
    .from(schema.onecConnections)
    .where(eq(schema.onecConnections.workspaceId, workspaceId))
    .limit(1)
  if (!row) return { connected: false }
  const config = parse<OnecConfig>(row.configJson, { stock: null, price: null })
  return {
    connected: true,
    status: row.status,
    lastError: row.lastError,
    connectedAt: row.createdAt,
    baseUrl: row.baseUrl,
    login: row.login,
    hasStock: Boolean(config.stock),
    hasPrice: Boolean(config.price),
    priceTypes: parse<OnecPriceType[]>(row.priceTypesJson, []),
    priceTypeKey: row.priceTypeKey,
  }
}

/**
 * Какой вид цен называть клиентам. Один в базе — он. Несколько — берём тот,
 * что назван розничным, если такой один; иначе не угадываем: назвать
 * розничному покупателю оптовую цену хуже, чем не назвать никакой.
 */
function guessPriceType(types: OnecPriceType[]): string | null {
  if (types.length === 1) return types[0].key
  const retail = types.filter((t) => /розни|retail|chakana/i.test(t.name))
  return retail.length === 1 ? retail[0].key : null
}

/**
 * Подключить или заменить базу. Сначала пробы: они проверяют логин и пароль и
 * выясняют, что в базе есть. Не прошли — в хранилище ничего не меняется.
 */
export async function connectOnec(
  workspaceId: string,
  access: OnecConn,
  deps: { detect: typeof onecDetect } = { detect: onecDetect },
): Promise<{ ok: true } | { ok: false; error: OnecErrorCode }> {
  const baseUrl = normalizeOnecBaseUrl(access.baseUrl)
  if (!baseUrl) return { ok: false, error: "bad_address" }
  const conn: OnecConn = { baseUrl, login: access.login.trim(), password: access.password }

  let detected: Awaited<ReturnType<typeof onecDetect>>
  try {
    detected = await deps.detect(conn)
  } catch (e) {
    return { ok: false, error: e instanceof OnecError ? e.code : "unavailable" }
  }

  const values = {
    baseUrl,
    login: conn.login,
    passwordEncrypted: encryptSecret(conn.password),
    configJson: JSON.stringify({
      stock: detected.stock,
      price: detected.price,
    } satisfies OnecConfig),
    priceTypesJson: JSON.stringify(detected.priceTypes),
    priceTypeKey: guessPriceType(detected.priceTypes),
    status: "active",
    lastError: null,
    updatedAt: new Date(),
  }
  await db
    .insert(schema.onecConnections)
    .values({ workspaceId, ...values })
    .onConflictDoUpdate({ target: schema.onecConnections.workspaceId, set: values })
  return { ok: true }
}

/**
 * Выбрать вид цен (или null — цену не называть). Принимается только вид цен
 * из списка этой базы. "none" — подключения нет, "unknown" — такого вида нет.
 */
export async function setOnecPriceType(
  workspaceId: string,
  key: string | null,
): Promise<"ok" | "none" | "unknown"> {
  const [row] = await db
    .select({ priceTypesJson: schema.onecConnections.priceTypesJson })
    .from(schema.onecConnections)
    .where(eq(schema.onecConnections.workspaceId, workspaceId))
    .limit(1)
  if (!row) return "none"
  const known = parse<OnecPriceType[]>(row.priceTypesJson, [])
  if (key !== null && !known.some((t) => t.key === key)) return "unknown"
  await db
    .update(schema.onecConnections)
    .set({ priceTypeKey: key, updatedAt: new Date() })
    .where(eq(schema.onecConnections.workspaceId, workspaceId))
  return "ok"
}

export async function disconnectOnec(workspaceId: string): Promise<void> {
  await db.delete(schema.onecConnections).where(eq(schema.onecConnections.workspaceId, workspaceId))
}
