import { createHash, randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import { and, desc, eq, isNull } from "drizzle-orm"

/**
 * Ключи Developer API. Полный ключ виден один раз — при создании; дальше
 * сервер хранит только SHA-256, и утечка дампа базы не отдаёт чужой доступ.
 *
 * Формат: `rra_<base64url 32 байта>`. По префиксу "rra_" владелец находит
 * ключ в менеджере паролей, а список в кабинете показывает только key_prefix.
 */
export const API_KEY_PREFIX = "rra_"
/** Лимит ключей на воркспейс: их немного и они живые, не архив. */
export const API_KEYS_PER_WORKSPACE = 10

export type CreatedApiKey = {
  id: string
  name: string
  keyPrefix: string
  /** Полный ключ — только здесь, один раз. */
  key: string
  createdAt: Date
}

export type ApiKeyRow = typeof schema.apiKeys.$inferSelect

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex")
}

/** Создать ключ. Возвращает полный ключ — показать один раз и закрыть. */
export async function createApiKey(
  workspaceId: string,
  name: string,
): Promise<
  { ok: true; key: CreatedApiKey } | { ok: false; error: "key_limit_reached" | "invalid_name" }
> {
  const trimmed = name.trim()
  if (trimmed.length < 1 || trimmed.length > 100) return { ok: false, error: "invalid_name" }

  const existing = await db
    .select({ id: schema.apiKeys.id })
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.workspaceId, workspaceId), isNull(schema.apiKeys.revokedAt)))
  if (existing.length >= API_KEYS_PER_WORKSPACE) return { ok: false, error: "key_limit_reached" }

  const key = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`
  const [row] = await db
    .insert(schema.apiKeys)
    .values({
      workspaceId,
      name: trimmed,
      keyHash: hashKey(key),
      keyPrefix: key.slice(0, 9),
    })
    .returning()
  return {
    ok: true,
    key: {
      id: row.id,
      name: row.name,
      keyPrefix: row.keyPrefix,
      key,
      createdAt: row.createdAt,
    },
  }
}

/** Ключи воркспейса для списка в кабинете (без хэшей). */
export async function listApiKeys(workspaceId: string) {
  return db
    .select({
      id: schema.apiKeys.id,
      name: schema.apiKeys.name,
      keyPrefix: schema.apiKeys.keyPrefix,
      lastUsedAt: schema.apiKeys.lastUsedAt,
      revokedAt: schema.apiKeys.revokedAt,
      createdAt: schema.apiKeys.createdAt,
    })
    .from(schema.apiKeys)
    .where(eq(schema.apiKeys.workspaceId, workspaceId))
    .orderBy(desc(schema.apiKeys.createdAt))
}

/** Отозвать ключ (мягко: строка остаётся, ключ перестаёт работать). */
export async function revokeApiKey(workspaceId: string, keyId: string): Promise<boolean> {
  const [row] = await db
    .update(schema.apiKeys)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.apiKeys.workspaceId, workspaceId),
        eq(schema.apiKeys.id, keyId),
        isNull(schema.apiKeys.revokedAt),
      ),
    )
    .returning()
  return Boolean(row)
}

/**
 * Аутентификация по Bearer-ключу. Возвращает строку ключа и воркспейс или null.
 * Обновляет last_used_at, но не чаще раза в минуту — иначе каждый чат-запрос
 * интегратора пишет в базу только ради отметки времени.
 */
export async function authenticateApiKey(
  authorization: string | undefined,
): Promise<{ key: ApiKeyRow; workspaceId: string } | null> {
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : ""
  if (!token.startsWith(API_KEY_PREFIX)) return null

  const [row] = await db
    .select()
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.keyHash, hashKey(token)), isNull(schema.apiKeys.revokedAt)))
    .limit(1)
  if (!row) return null

  const now = new Date()
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(schema.apiKeys).set({ lastUsedAt: now }).where(eq(schema.apiKeys.id, row.id))
  }
  return { key: row, workspaceId: row.workspaceId }
}
