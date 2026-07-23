import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"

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

export async function isSupportAdmin(email: string | undefined | null): Promise<boolean> {
  if (!email) return false
  const [row] = await db
    .select({ email: schema.platformAdmins.email })
    .from(schema.platformAdmins)
    .where(eq(schema.platformAdmins.email, email.toLowerCase()))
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
