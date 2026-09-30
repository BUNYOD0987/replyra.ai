import { db, schema } from "@replyra/db"
import { listAmoLeads } from "@replyra/shared"
import { Elysia, t } from "elysia"
import { clampLimit } from "../../lib/query"
import { getAgent } from "../../services/agents"
import { AmoError, connect, disconnect, getConnection, getCredentials } from "../../services/amocrm"
import { getConnection as getBitrix24Connection } from "../../services/bitrix24"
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
      // One CRM per workspace — lead sync routes every lead to Bitrix24 when
      // both exist, so a second connection would sit "active" and forever
      // empty. Refuse it honestly instead.
      if (await getBitrix24Connection(ws.id)) {
        set.status = 409
        return { error: "other_crm_connected" }
      }
      // The agent reference must belong to this workspace, not just exist.
      if (body.agentId && !(await getAgent(ws.id, body.agentId))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      try {
        set.status = 201
        const conn = await connect(ws.id, body.agentId ?? null, body.account, body.token)
        await db.insert(schema.auditLogs).values({
          workspaceId: ws.id,
          actorId: user.id,
          action: "crm.amocrm.connect",
          payloadJson: JSON.stringify({ account: `${conn.subdomain}.${conn.domain}` }),
        })
        return conn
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
      // Повторное отключение — не ошибка (204, как было), но и не событие:
      // в журнал пишем, только если подключение действительно было.
      if (await disconnect(ws.id)) {
        await db.insert(schema.auditLogs).values({
          workspaceId: ws.id,
          actorId: user.id,
          action: "crm.amocrm.disconnect",
        })
      }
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
          clampLimit(query.limit, 50, 250),
        )
        return { leads }
      } catch (e) {
        set.status = 502
        return { error: e instanceof AmoError ? e.code : "amocrm_unreachable" }
      }
    },
    { auth: true, query: t.Object({ limit: t.Optional(t.String()) }) },
  )
