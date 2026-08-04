import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"

/**
 * Бан пользователя платформой.
 *
 * Сессии удаляем в той же операции: без этого уже вошедший владелец продолжал
 * бы пользоваться кабинетом до истечения куки (30 дней), и бан не означал бы
 * ничего для того, кто уже внутри.
 */
export async function banUser(targetId: string, actorId: string, reason: string): Promise<void> {
  await db
    .update(schema.user)
    .set({ bannedAt: new Date(), banReason: reason, bannedBy: actorId })
    .where(eq(schema.user.id, targetId))
  await db.delete(schema.session).where(eq(schema.session.userId, targetId))
}

/** Снять бан. Все три поля гасим вместе — иначе останется мусорная причина. */
export async function unbanUser(targetId: string): Promise<void> {
  await db
    .update(schema.user)
    .set({ bannedAt: null, banReason: null, bannedBy: null })
    .where(eq(schema.user.id, targetId))
}

/** Причина бана или null. Используется хуком входа. */
export async function getBan(userId: string): Promise<{ reason: string } | null> {
  const [row] = await db
    .select({ bannedAt: schema.user.bannedAt, banReason: schema.user.banReason })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1)
  if (!row?.bannedAt) return null
  return { reason: row.banReason ?? "" }
}
