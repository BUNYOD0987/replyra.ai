import { db, schema } from "@replyra/db"
import {
  BillzError,
  type BillzErrorCode,
  type BillzToken,
  billzLogin,
  encryptSecret,
} from "@replyra/shared"
import { eq } from "drizzle-orm"

/**
 * Подключение BILLZ к воркспейсу: владелец вставляет ключ интеграции, агент
 * получает склад — цену и остаток товара на эту минуту (см. @replyra/ai,
 * stock.ts). Здесь — только хранение ключа; сам поиск живёт рядом с агентом.
 */

export type BillzStatus =
  | { connected: false }
  | { connected: true; status: string; lastError: string | null; connectedAt: Date }

/** Что показать в кабинете. Ни ключ, ни токен отсюда не уходят. */
export async function getBillzStatus(workspaceId: string): Promise<BillzStatus> {
  const [row] = await db
    .select({
      status: schema.billzConnections.status,
      lastError: schema.billzConnections.lastError,
      connectedAt: schema.billzConnections.createdAt,
    })
    .from(schema.billzConnections)
    .where(eq(schema.billzConnections.workspaceId, workspaceId))
    .limit(1)
  return row ? { connected: true, ...row } : { connected: false }
}

/**
 * Подключить или заменить ключ. Сначала входим по ключу в BILLZ: так владелец
 * сразу узнаёт, что ключ не тот, а не через час — от клиента, которому агент
 * ответил «уточню у коллеги». Не вошли — в базе ничего не меняется, прежнее
 * подключение продолжает работать.
 */
export async function connectBillz(
  workspaceId: string,
  secretKey: string,
  deps: { login: (key: string) => Promise<BillzToken> } = { login: billzLogin },
): Promise<{ ok: true } | { ok: false; error: BillzErrorCode }> {
  const key = secretKey.trim()
  let token: BillzToken
  try {
    token = await deps.login(key)
  } catch (e) {
    return { ok: false, error: e instanceof BillzError ? e.code : "unavailable" }
  }

  const values = {
    secretKeyEncrypted: encryptSecret(key),
    accessTokenEncrypted: encryptSecret(token.accessToken),
    tokenExpiresAt: new Date(token.expiresAt),
    status: "active",
    lastError: null,
    updatedAt: new Date(),
  }
  await db
    .insert(schema.billzConnections)
    .values({ workspaceId, ...values })
    .onConflictDoUpdate({ target: schema.billzConnections.workspaceId, set: values })
  return { ok: true }
}

export async function disconnectBillz(workspaceId: string): Promise<void> {
  await db
    .delete(schema.billzConnections)
    .where(eq(schema.billzConnections.workspaceId, workspaceId))
}
