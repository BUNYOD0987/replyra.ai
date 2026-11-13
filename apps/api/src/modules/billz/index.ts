import { Elysia, t } from "elysia"
import { connectBillz, disconnectBillz, getBillzStatus } from "../../services/billz"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

export const billzModule = new Elysia({ prefix: "/billz", tags: ["billz"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return getBillzStatus(ws.id)
    },
    { auth: true },
  )
  // Ключ проверяется входом в BILLZ прямо сейчас: неверный не сохраняется.
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const res = await connectBillz(ws.id, body.secretKey)
      if (!res.ok) {
        // Неверный ключ — ошибка владельца (400); BILLZ не ответил — не его (502).
        set.status = res.error === "invalid_key" || res.error === "forbidden" ? 400 : 502
        return { error: res.error }
      }
      set.status = 201
      return getBillzStatus(ws.id)
    },
    // Настоящий ключ длинный; короткая строка — опечатка, до BILLZ её не носим.
    { auth: true, body: t.Object({ secretKey: t.String({ minLength: 16, maxLength: 1000 }) }) },
  )
  .delete(
    "/",
    async ({ user, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await disconnectBillz(ws.id)
      set.status = 204
    },
    { auth: true },
  )
