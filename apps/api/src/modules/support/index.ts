import { db, schema } from "@replyra/db"
import { Elysia, t } from "elysia"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * «Написать разработчику»: сообщение владельца из настроек падает прямо в
 * Developer-консоль платформенного админа. Воркспейс — best-effort: обращение
 * принимается и от аккаунта, у которого воркспейса ещё нет.
 */
export const supportModule = new Elysia({ prefix: "/support", tags: ["support"] }).use(authPlugin).post(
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
