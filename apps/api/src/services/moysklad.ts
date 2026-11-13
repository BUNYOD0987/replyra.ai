import { db, schema } from "@replyra/db"
import {
  MoyskladError,
  type MoyskladErrorCode,
  encryptSecret,
  moyskladCheckToken,
} from "@replyra/shared"
import { eq } from "drizzle-orm"

/**
 * Подключение МойСклад к воркспейсу — близнец BILLZ (services/billz.ts):
 * владелец вставляет токен доступа, агент получает склад. Здесь — только
 * хранение токена; сам поиск живёт рядом с агентом (@replyra/ai, stock.ts).
 */

export type MoyskladStatus =
  | { connected: false }
  | { connected: true; status: string; lastError: string | null; connectedAt: Date }

/** Что показать в кабинете. Токен отсюда не уходит. */
export async function getMoyskladStatus(workspaceId: string): Promise<MoyskladStatus> {
  const [row] = await db
    .select({
      status: schema.moyskladConnections.status,
      lastError: schema.moyskladConnections.lastError,
      connectedAt: schema.moyskladConnections.createdAt,
    })
    .from(schema.moyskladConnections)
    .where(eq(schema.moyskladConnections.workspaceId, workspaceId))
    .limit(1)
  return row ? { connected: true, ...row } : { connected: false }
}

/**
 * Подключить или заменить токен. Сначала проверяем его запросом в МойСклад —
 * заодно узнаём валюту аккаунта. Не прошёл — в базе ничего не меняется.
 */
export async function connectMoysklad(
  workspaceId: string,
  token: string,
  deps: { check: (token: string) => Promise<{ currency: string | null }> } = {
    check: moyskladCheckToken,
  },
): Promise<{ ok: true } | { ok: false; error: MoyskladErrorCode }> {
  const clean = token.trim()
  let currency: string | null
  try {
    currency = (await deps.check(clean)).currency
  } catch (e) {
    return { ok: false, error: e instanceof MoyskladError ? e.code : "unavailable" }
  }

  const values = {
    tokenEncrypted: encryptSecret(clean),
    currency,
    status: "active",
    lastError: null,
    updatedAt: new Date(),
  }
  await db
    .insert(schema.moyskladConnections)
    .values({ workspaceId, ...values })
    .onConflictDoUpdate({ target: schema.moyskladConnections.workspaceId, set: values })
  return { ok: true }
}

export async function disconnectMoysklad(workspaceId: string): Promise<void> {
  await db
    .delete(schema.moyskladConnections)
    .where(eq(schema.moyskladConnections.workspaceId, workspaceId))
}
