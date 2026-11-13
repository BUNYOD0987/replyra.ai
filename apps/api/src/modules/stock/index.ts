import { Elysia, t } from "elysia"
import { getStockOverview, parseStockWindow } from "../../services/stock-monitor"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

const nullable = <T extends Parameters<typeof t.Union>[0][number]>(schema: T) =>
  t.Union([schema, t.Null()])

/**
 * Страница «Склад»: здоровье подключения складской системы и спрос на товары
 * по журналу проверок. Подключение самих систем — в своих модулях (/billz,
 * /moysklad, /onec); здесь только чтение.
 */
export const stockModule = new Elysia({ prefix: "/stock", tags: ["stock"] }).use(authPlugin).get(
  "/overview",
  async ({ user, query }) => {
    const ws = await requireUserWorkspace(user.id)
    return getStockOverview(ws.id, parseStockWindow(query.days))
  },
  {
    auth: true,
    query: t.Object({ days: t.Optional(t.String()) }),
    response: t.Object({
      days: t.Number(),
      connections: t.Array(
        t.Object({
          provider: t.Union([t.Literal("billz"), t.Literal("moysklad"), t.Literal("onec")]),
          status: t.String(),
          lastError: nullable(t.String()),
          connectedAt: t.String(),
        }),
      ),
      health: t.Object({
        state: t.Union([
          t.Literal("disconnected"),
          t.Literal("broken"),
          t.Literal("failing"),
          t.Literal("idle"),
          t.Literal("ok"),
        ]),
        lastOkAt: nullable(t.String()),
        lastErrorAt: nullable(t.String()),
        lastErrorCode: nullable(t.String()),
        checks24h: t.Number(),
        errors24h: t.Number(),
      }),
      totals: t.Object({
        checks: t.Number(),
        found: t.Number(),
        notFound: t.Number(),
        errors: t.Number(),
        outOfStock: t.Number(),
        avgMs: nullable(t.Number()),
      }),
      trend: t.Array(t.Object({ day: t.String(), checks: t.Number(), errors: t.Number() })),
      topProducts: t.Array(
        t.Object({
          name: t.String(),
          checks: t.Number(),
          stock: nullable(t.Number()),
          price: nullable(t.Number()),
          currency: nullable(t.String()),
          lastAt: t.String(),
        }),
      ),
      outOfStock: t.Array(t.Object({ name: t.String(), checks: t.Number(), lastAt: t.String() })),
      lowStock: t.Array(t.Object({ name: t.String(), stock: t.Number(), lastAt: t.String() })),
      notFound: t.Array(t.Object({ query: t.String(), checks: t.Number(), lastAt: t.String() })),
      recent: t.Array(
        t.Object({
          at: t.String(),
          query: t.String(),
          outcome: t.String(),
          errorCode: nullable(t.String()),
          name: nullable(t.String()),
          stock: nullable(t.Number()),
          price: nullable(t.Number()),
          currency: nullable(t.String()),
          availability: nullable(t.String()),
          sandbox: t.Boolean(),
        }),
      ),
    }),
  },
)
