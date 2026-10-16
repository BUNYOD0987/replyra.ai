import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"

/**
 * Двухуровневый гейт платформы.
 *
 * developer — аккаунт из ADMIN_USER_IDS (env), а пока он не задан — email из
 * ADMIN_EMAILS. Полный доступ; единственный, кто управляет админами.
 * admin — запись в platform_admins (БД). developer ⊇ admin.
 */

/** Кто спрашивает — пользователь сессии или цель действия. */
export type Who = { id: string; email?: string | null } | null | undefined

// Имена переменных — буквально (process.env.X): по ним сверяется .env.example.
const envList = (raw: string | undefined, lower = false): string[] =>
  (raw ?? "")
    .split(",")
    .map((e) => (lower ? e.trim().toLowerCase() : e.trim()))
    .filter(Boolean)

export function isDeveloperEmail(email: string | undefined | null): boolean {
  if (!email) return false
  return envList(process.env.ADMIN_EMAILS, true).includes(email.toLowerCase())
}

/**
 * Роль developer принадлежит аккаунту, как и роль admin. Сверка по строке
 * email отдавала полный доступ ЛЮБОМУ аккаунту на этот адрес: владелец удалил
 * свой аккаунт, кто-то зарегистрировался на тот же email — и он developer
 * (почта не подтверждается). С ADMIN_USER_IDS новый аккаунт на тот же адрес —
 * другой id без роли. ADMIN_EMAILS остаётся запасным путём, пока id не задан,
 * чтобы выкатка не заперла владельца снаружи.
 */
export function isDeveloper(who: Who): boolean {
  if (!who) return false
  const ids = envList(process.env.ADMIN_USER_IDS)
  if (ids.length > 0) return ids.includes(who.id)
  return isDeveloperEmail(who.email)
}

/**
 * Роль admin принадлежит аккаунту (platform_admins.user_id). Удалённый аккаунт
 * уносит запись каскадом, и новый аккаунт на тот же адрес — это другой id без
 * роли.
 */
export async function isSupportAdmin(who: Who): Promise<boolean> {
  if (!who) return false
  const [row] = await db
    .select({ userId: schema.platformAdmins.userId })
    .from(schema.platformAdmins)
    .where(eq(schema.platformAdmins.userId, who.id))
    .limit(1)
  return Boolean(row)
}

/** Может помогать пользователям: developer ИЛИ admin. */
export async function canHelpUsers(who: Who): Promise<boolean> {
  return isDeveloper(who) || (await isSupportAdmin(who))
}

export type PlatformRole = "developer" | "admin" | null

export async function platformRole(who: Who): Promise<PlatformRole> {
  if (isDeveloper(who)) return "developer"
  if (await isSupportAdmin(who)) return "admin"
  return null
}
