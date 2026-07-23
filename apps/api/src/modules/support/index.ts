import { db, schema } from "@replyra/db"
import { desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * «Написать разработчику»: сообщение владельца из настроек падает прямо в
 * Developer-консоль платформенного админа. Воркспейс — best-effort: обращение
 * принимается и от аккаунта, у которого воркспейса ещё нет.
 */
export const supportModule = new Elysia({ prefix: "/support", tags: ["support"] })
  .use(authPlugin)
  .post(
    "/",
    async ({ user, body }) => {
      const ws = await requireUserWorkspace(user.id).catch(() => null)
      const [row] = await db
        .insert(schema.supportMessages)
        .values({
          workspaceId: ws?.id ?? null,
          userId: user.id,
          email: user.email,
          text: body.text.trim(),
        })
        .returning({ id: schema.supportMessages.id })
      return { ok: true, id: row?.id }
    },
    {
      auth: true,
      body: t.Object({ text: t.String({ minLength: 3, maxLength: 2000 }) }),
      detail: { summary: "Сообщение разработчику из настроек" },
    },
  )
  /** Свои обращения с ответами разработчика — история в карточке настроек. */
  .get(
    "/mine",
    async ({ user }) =>
      db
        .select({
          id: schema.supportMessages.id,
          text: schema.supportMessages.text,
          status: schema.supportMessages.status,
          reply: schema.supportMessages.reply,
          repliedAt: schema.supportMessages.repliedAt,
          createdAt: schema.supportMessages.createdAt,
        })
        .from(schema.supportMessages)
        .where(eq(schema.supportMessages.userId, user.id))
        .orderBy(desc(schema.supportMessages.createdAt))
        .limit(20),
    { auth: true, detail: { summary: "Мои обращения и ответы разработчика" } },
  )
