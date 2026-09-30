import { db, schema } from "@replyra/db"
import { desc, eq, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { isDeveloperEmail } from "../../lib/admin"
import { recordPlatformAction } from "../../services/ban"
import { authPlugin } from "../auth/plugin"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Управление support-админами. Только developer (ADMIN_EMAILS).
 *
 * platform_admins — источник истины для admin-уровня. Developer добавляет/убирает
 * записи; каждый маршрут пере-проверяет isDeveloperEmail и 403-ит остальных.
 *
 * Снаружи API говорит адресами (консоль показывает и принимает email), а в базе
 * роль привязана к аккаунту: email здесь только чтобы найти его id.
 */

/** Аккаунт по адресу — без учёта регистра, как вход. */
async function findUserByEmail(email: string) {
  const [row] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(sql`lower(${schema.user.email})`, email))
    .limit(1)
  return row ?? null
}
export const adminsModule = new Elysia({ prefix: "/admin", tags: ["admin"] })
  .use(authPlugin)
  .get(
    "/admins",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return db
        .select({
          email: schema.user.email,
          grantedBy: schema.platformAdmins.grantedBy,
          createdAt: schema.platformAdmins.createdAt,
        })
        .from(schema.platformAdmins)
        .innerJoin(schema.user, eq(schema.user.id, schema.platformAdmins.userId))
        .orderBy(desc(schema.platformAdmins.createdAt))
    },
    { auth: true },
  )
  .post(
    "/admins",
    async ({ user, body, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const email = body.email.trim().toLowerCase()
      if (!EMAIL_RE.test(email)) {
        set.status = 400
        return { error: "invalid_email" }
      }
      // Права выдаются на адрес, а подтверждения почты в системе нет: пока
      // такого пользователя не существует, запись в platform_admins — это
      // приглашение для любого, кто зарегистрируется на этот адрес первым.
      // Поэтому выдаём права только СУЩЕСТВУЮЩЕМУ аккаунту: тогда адрес уже
      // занят человеком, которому мы их и даём.
      const existing = await findUserByEmail(email)
      if (!existing) {
        set.status = 404
        return { error: "user_not_registered" }
      }
      const granted = await db
        .insert(schema.platformAdmins)
        .values({ userId: existing.id, grantedBy: user.email.toLowerCase() })
        .onConflictDoNothing()
        .returning({ userId: schema.platformAdmins.userId })
      // В журнал — только настоящая выдача: повторный клик по уже выданной
      // роли ничего не меняет и не должен выглядеть как второе событие.
      if (granted.length > 0) await recordPlatformAction(user.id, "admin.grant", { email })
      return { ok: true, email }
    },
    { auth: true, body: t.Object({ email: t.String({ minLength: 3, maxLength: 200 }) }) },
  )
  .delete(
    "/admins/:email",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const email = params.email.trim().toLowerCase()
      const target = await findUserByEmail(email)
      const revoked = target
        ? await db
            .delete(schema.platformAdmins)
            .where(eq(schema.platformAdmins.userId, target.id))
            .returning({ userId: schema.platformAdmins.userId })
        : []
      if (revoked.length > 0) await recordPlatformAction(user.id, "admin.revoke", { email })
      return { ok: true }
    },
    { auth: true, params: t.Object({ email: t.String() }) },
  )
