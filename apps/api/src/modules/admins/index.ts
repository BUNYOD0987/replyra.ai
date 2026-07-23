import { db, schema } from "@replyra/db"
import { desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { isDeveloperEmail } from "../../lib/admin"
import { authPlugin } from "../auth/plugin"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Управление support-админами. Только developer (ADMIN_EMAILS).
 *
 * platform_admins — источник истины для admin-уровня. Developer добавляет/убирает
 * записи; каждый маршрут пере-проверяет isDeveloperEmail и 403-ит остальных.
 */
export const adminsModule = new Elysia({ prefix: "/admin", tags: ["admin"] })
  .use(authPlugin)
  .get(
    "/admins",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return db.select().from(schema.platformAdmins).orderBy(desc(schema.platformAdmins.createdAt))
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
      await db
        .insert(schema.platformAdmins)
        .values({ email, grantedBy: user.email.toLowerCase() })
        .onConflictDoNothing()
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
      await db
        .delete(schema.platformAdmins)
        .where(eq(schema.platformAdmins.email, params.email.toLowerCase()))
      return { ok: true }
    },
    { auth: true, params: t.Object({ email: t.String() }) },
  )
