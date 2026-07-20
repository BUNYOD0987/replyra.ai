import { Elysia, t } from "elysia"
import { getConversation, listConversations } from "../../services/conversations"
import {
  OperatorError,
  pauseAgent,
  resumeAgent,
  sendOperatorReply,
} from "../../services/operator"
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

  /* ── Operator takeover ──────────────────────────────────────── */
  .post(
    "/:id/reply",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      try {
        return await sendOperatorReply(ws.id, params.id, body.text.trim())
      } catch (e) {
        set.status = e instanceof OperatorError && e.code === "conversation_not_found" ? 404 : 400
        return { error: e instanceof OperatorError ? e.code : "reply_failed" }
      }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ text: t.String({ minLength: 1, maxLength: 4000 }) }),
    },
  )
  .post(
    "/:id/agent",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      try {
        return body.enabled ? resumeAgent(ws.id, params.id) : pauseAgent(ws.id, params.id)
      } catch (e) {
        set.status = 404
        return { error: e instanceof OperatorError ? e.code : "not_found" }
      }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ enabled: t.Boolean() }),
    },
  )
