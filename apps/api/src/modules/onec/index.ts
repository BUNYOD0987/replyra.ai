import { Elysia, t } from "elysia"
import { connectOnec, disconnectOnec, getOnecStatus, setOnecPriceType } from "../../services/onec"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/** Отказы, которые исправляет сам владелец (адрес, пароль, настройка базы). */
const OWNER_ERRORS = new Set(["bad_address", "invalid_key", "forbidden", "catalog_not_found"])

export const onecModule = new Elysia({ prefix: "/onec", tags: ["onec"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return getOnecStatus(ws.id)
    },
    { auth: true },
  )
  // База проверяется пробами прямо сейчас: неверный доступ не сохраняется.
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const res = await connectOnec(ws.id, body)
      if (!res.ok) {
        set.status = OWNER_ERRORS.has(res.error) ? 400 : 502
        return { error: res.error }
      }
      set.status = 201
      return getOnecStatus(ws.id)
    },
    {
      auth: true,
      body: t.Object({
        baseUrl: t.String({ minLength: 4, maxLength: 500 }),
        login: t.String({ minLength: 1, maxLength: 200 }),
        // У пользователя 1С пароль может быть пустым.
        password: t.String({ maxLength: 500 }),
      }),
    },
  )
  // Вид цен, который агент называет клиентам; null — цену не называть.
  .patch(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const res = await setOnecPriceType(ws.id, body.priceTypeKey)
      if (res === "none") {
        set.status = 404
        return { error: "not_connected" }
      }
      if (res === "unknown") {
        set.status = 400
        return { error: "unknown_price_type" }
      }
      return getOnecStatus(ws.id)
    },
    {
      auth: true,
      body: t.Object({ priceTypeKey: t.Union([t.String({ maxLength: 64 }), t.Null()]) }),
    },
  )
  .delete(
    "/",
    async ({ user, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await disconnectOnec(ws.id)
      set.status = 204
    },
    { auth: true },
  )
