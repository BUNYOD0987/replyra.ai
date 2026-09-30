import { db, schema } from "@replyra/db"
import { eq, sql } from "drizzle-orm"

/**
 * Двухуровневый гейт платформы.
 *
 * developer — email в ADMIN_EMAILS (env). Полный доступ; единственный, кто
 * управляет админами. admin — запись в platform_admins (БД). developer ⊇ admin.
 */
export function isDeveloperEmail(email: string | undefined | null): boolean {
  if (!email) return false
  const devs = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return devs.includes(email.toLowerCase())
}

/**
 * Роль admin принадлежит аккаунту (platform_admins.user_id), а email здесь —
 * лишь способ найти этот аккаунт. Удалённый аккаунт уносит запись каскадом, и
 * новый аккаунт на тот же адрес — это другой id без роли.
 */
export async function isSupportAdmin(email: string | undefined | null): Promise<boolean> {
  if (!email) return false
  const [row] = await db
    .select({ userId: schema.platformAdmins.userId })
    .from(schema.platformAdmins)
    .innerJoin(schema.user, eq(schema.user.id, schema.platformAdmins.userId))
    .where(eq(sql`lower(${schema.user.email})`, email.toLowerCase()))
    .limit(1)
  return Boolean(row)
}

/** Может помогать пользователям: developer ИЛИ admin. */
export async function canHelpUsers(email: string | undefined | null): Promise<boolean> {
  return isDeveloperEmail(email) || (await isSupportAdmin(email))
}

export type PlatformRole = "developer" | "admin" | null

export async function platformRole(email: string | undefined | null): Promise<PlatformRole> {
  if (isDeveloperEmail(email)) return "developer"
  if (await isSupportAdmin(email)) return "admin"
  return null
}
