import { Elysia, t } from "elysia"
import { listOrders, listOrdersForExport, setOrderStatus } from "../../services/orders"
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

  // GET /orders/export — CSV для Excel (BOM + «;» — узбекский Excel так
  // открывает без импорт-мастера). Лимит выше списка кабинета: выгрузка
  // для бухгалтера, а не для экрана.
  .get(
    "/export",
    async ({ user, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const rows = await listOrdersForExport(ws.id)
      const header = ["Дата", "Статус", "Клиент", "Телефон", "Товары", "Адрес", "Комментарий"]
      const lines = [header.join(";")]
      for (const o of rows) {
        const cell = (v: string | null) =>
          `"${(v ?? "").replace(/"/g, '""').replace(/[\r\n]+/g, " ")}"`
        lines.push(
          [
            o.createdAt.toISOString().slice(0, 16).replace("T", " "),
            o.status,
            cell(o.customerName),
            cell(o.phone),
            cell(o.items),
            cell(o.address),
            cell(o.comment),
          ].join(";"),
        )
      }
      set.headers["content-type"] = "text/csv; charset=utf-8"
      set.headers["content-disposition"] = 'attachment; filename="orders.csv"'
      return `\ufeff${lines.join("\n")}`
    },
    { auth: true },
  )
