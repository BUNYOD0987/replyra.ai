import { listAmoLeads } from "@replyra/shared"
import { Elysia, t } from "elysia"
import { AmoError, connect, disconnect, getConnection, getCredentials } from "../../services/amocrm"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

export const amocrmModule = new Elysia({ prefix: "/amocrm", tags: ["amocrm"] })
  .use(authPlugin)
  .get(
    "/connection",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return getConnection(ws.id)
    },
    { auth: true },
  )
  .post(
    "/connection",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      try {
        set.status = 201
        return await connect(ws.id, body.agentId ?? null, body.account, body.token)
      } catch (e) {
        set.status = 400
        // amoCRM's own failure reasons, mapped to codes the UI can explain.
        // Anything else collapses to one code: the raw error describes a
        // request that carries the token in a header.
        return { error: e instanceof AmoError ? e.code : "connect_failed" }
      }
    },
    {
      auth: true,
      body: t.Object({
        account: t.String({ minLength: 1, maxLength: 200 }),
        token: t.String({ minLength: 10, maxLength: 4000 }),
        agentId: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    },
  )
  .delete(
    "/connection",
    async ({ user, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await disconnect(ws.id)
      set.status = 204
    },
    { auth: true },
  )
  .get(
    "/leads",
    async ({ user, query, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const cred = await getCredentials(ws.id)
      if (!cred) {
        set.status = 400
        return { error: "no_amocrm_connection" }
      }
      try {
        const leads = await listAmoLeads(
          cred.subdomain,
          cred.domain,
          cred.token,
          Number(query.limit ?? 50),
        )
        return { leads }
      } catch (e) {
        set.status = 502
        return { error: e instanceof AmoError ? e.code : "amocrm_unreachable" }
      }
    },
    { auth: true, query: t.Object({ limit: t.Optional(t.String()) }) },
  )
