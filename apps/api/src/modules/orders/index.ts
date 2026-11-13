import { Elysia, t } from "elysia"
import { listOrders, setOrderStatus } from "../../services/orders"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/** new → confirmed → done; cancelled — из любого. Порядок не навязываем:
 *  владелец мог созвониться с клиентом раньше, чем открыл кабинет. */
const statusSchema = t.Union([
  t.Literal("new"),
  t.Literal("confirmed"),
  t.Literal("done"),
  t.Literal("cancelled"),
])

export const ordersModule = new Elysia({ prefix: "/orders", tags: ["orders"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return listOrders(ws.id)
    },
    { auth: true },
  )
  .patch(
    "/:id",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const order = await setOrderStatus(ws.id, params.id, body.status)
      if (!order) {
        set.status = 404
        return { error: "order_not_found" }
      }
      return order
    },
    { auth: true, params: t.Object({ id: t.String() }), body: t.Object({ status: statusSchema }) },
  )
