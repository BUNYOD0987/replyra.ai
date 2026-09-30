import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { isDeveloperEmail } from "../lib/admin"

/** Цель платформенного действия — то немногое, что нужно для решения. */
type Target = { id: string; email: string; bannedAt: Date | null }

/**
 * Кого трогать нельзя: себя и любого другого developer'а.
 *
 * Без второй половины двое владельцев платформы могут заблокировать друг
 * друга и остаться без доступа: ADMIN_EMAILS правится только на сервере, а
 * забаненный туда не попадёт.
 */
export function isProtectedTarget(target: { id: string; email: string }, actorId: string): boolean {
  return target.id === actorId || isDeveloperEmail(target.email)
}

/**
 * Можно ли выполнить действие. `null` — можно, иначе код отказа.
 *
 * Вынесено из маршрутов отдельной функцией, потому что иначе эти правила не
 * проверить: гейт developer'а читает ADMIN_EMAILS в процессе API, и подделать
 * роль HTTP-запросом снаружи нельзя. Ровно поэтому admin-auth.test.ts гоняет
 * isDeveloperEmail в процессе, а не через сеть.
 *
 * Защита цели проверяется ПЕРВОЙ: «себя нельзя» важнее, чем «не забанен».
 */
export function checkBanAction(
  action: "ban" | "unban" | "delete",
  target: Target,
  actorId: string,
): "protected_user" | "already_banned" | "not_banned" | "must_ban_first" | null {
  if (isProtectedTarget(target, actorId)) return "protected_user"
  if (action === "ban") return target.bannedAt ? "already_banned" : null
  if (action === "unban") return target.bannedAt ? null : "not_banned"
  // Удалить можно только уже забаненного: бан мгновенно останавливает вред и
  // обратим, удаление — второй осознанный шаг. Снести живого клиента одним
  // кликом нельзя.
  return target.bannedAt ? null : "must_ban_first"
}

/**
 * Платформенное действие в журнал. workspaceId намеренно null: бан, удаление и
 * выдача роли относятся к человеку, а не к воркспейсу, и запись обязана пережить удаление
 * воркспейса (см. миграцию, снявшую notNull с audit_logs.workspace_id).
 */
export async function recordPlatformAction(
  actorId: string | null,
  action: "user.ban" | "user.unban" | "user.delete" | "admin.grant" | "admin.revoke",
  payload: Record<string, unknown>,
): Promise<void> {
  await db.insert(schema.auditLogs).values({
    workspaceId: null,
    actorId,
    action,
    payloadJson: JSON.stringify(payload),
  })
}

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
