import { Elysia, t } from "elysia"
import { connectMoysklad, disconnectMoysklad, getMoyskladStatus } from "../../services/moysklad"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

export const moyskladModule = new Elysia({ prefix: "/moysklad", tags: ["moysklad"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return getMoyskladStatus(ws.id)
    },
    { auth: true },
  )
  // Токен проверяется запросом в МойСклад прямо сейчас: неверный не сохраняется.
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const res = await connectMoysklad(ws.id, body.token)
      if (!res.ok) {
        // Неверный токен — ошибка владельца (400); МойСклад не ответил — не его (502).
        set.status = res.error === "invalid_key" || res.error === "forbidden" ? 400 : 502
        return { error: res.error }
      }
      set.status = 201
      return getMoyskladStatus(ws.id)
    },
    { auth: true, body: t.Object({ token: t.String({ minLength: 16, maxLength: 1000 }) }) },
  )
  .delete(
    "/",
    async ({ user, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await disconnectMoysklad(ws.id)
      set.status = 204
    },
    { auth: true },
  )
