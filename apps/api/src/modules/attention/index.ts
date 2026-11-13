import { Elysia, t } from "elysia"
import { getAttention } from "../../services/attention"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

const nullable = <T extends Parameters<typeof t.Union>[0][number]>(schema: T) =>
  t.Union([schema, t.Null()])

/**
 * Колокольчик кабинета — что сейчас требует владельца. Кабинет опрашивает
 * этот маршрут раз в минуту, пока вкладка видна, поэтому он обязан оставаться
 * дешёвым: счётчики и по три строки на раздел, без переписки.
 */
export const attentionModule = new Elysia({ prefix: "/attention", tags: ["attention"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return getAttention(ws.id)
    },
    {
      auth: true,
      response: t.Object({
        waiting: t.Object({
          count: t.Number(),
          items: t.Array(
            t.Object({
              id: t.String(),
              name: nullable(t.String()),
              channel: t.String(),
              at: t.String(),
            }),
          ),
        }),
        orders: t.Object({
          count: t.Number(),
          items: t.Array(
            t.Object({
              id: t.String(),
              customer: nullable(t.String()),
              items: t.String(),
              at: t.String(),
            }),
          ),
        }),
        stock: nullable(
          t.Object({
            state: t.Union([t.Literal("failing"), t.Literal("broken")]),
            provider: t.Union([t.Literal("billz"), t.Literal("moysklad"), t.Literal("onec")]),
          }),
        ),
        knowledgeFailed: t.Number(),
        gaps: t.Number(),
        quota: nullable(t.Object({ used: t.Number(), quota: t.Number(), percent: t.Number() })),
        urgent: t.Number(),
      }),
    },
  )
