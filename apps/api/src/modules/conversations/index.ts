import { Elysia, t } from "elysia"
import { getConversation, listConversations } from "../../services/conversations"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * The inbox. Everything the agent has answered, readable by the owner.
 *
 * Until this existed the product recorded every conversation and showed the
 * owner none of them — the page in the app was a hardcoded list of invented
 * customers.
 */
export const conversationsModule = new Elysia({ prefix: "/conversations", tags: ["conversations"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user, query }) => {
      const ws = await requireUserWorkspace(user.id)
      const limit = Math.min(Number(query.limit ?? 50) || 50, 200)
      return listConversations(ws.id, limit)
    },
    { auth: true, query: t.Object({ limit: t.Optional(t.String()) }) },
  )
  .get(
    "/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const found = await getConversation(ws.id, params.id)
      if (!found) {
        set.status = 404
        return { error: "conversation_not_found" }
      }
      return found
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
