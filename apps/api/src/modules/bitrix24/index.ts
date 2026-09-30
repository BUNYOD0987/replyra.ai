import { db, schema } from "@replyra/db"
import { Elysia, t } from "elysia"
import { clampLimit } from "../../lib/query"
import { getAgent } from "../../services/agents"
import { getConnection as getAmoConnection } from "../../services/amocrm"
import {
  Bitrix24Error,
  connectPortal,
  deleteConnection,
  getConnection,
  getWebhookUrl,
  listLeads,
} from "../../services/bitrix24"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * Bitrix24 CRM channel — inbound-webhook based (no OAuth, no App Review).
 * The user pastes their portal's webhook URL; we validate it, store it
 * encrypted, and use it to create leads (on new conversations) and list
 * leads (for the CRM Kanban page).
 */
export const bitrix24Module = new Elysia({
  prefix: "/bitrix24",
  tags: ["bitrix24"],
})
  .use(authPlugin)

  .get(
    "/connection",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const conn = await getConnection(ws.id)
      if (!conn) return null
      // Never expose the encrypted webhook URL — only metadata.
      return {
        id: conn.id,
        portalUrl: conn.portalUrl,
        status: conn.status,
        agentId: conn.agentId,
        createdAt: conn.createdAt,
      }
    },
    { auth: true },
  )

  .post(
    "/connection",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // One CRM per workspace — mirror of the check in the amoCRM module:
      // lead sync sends everything to whichever CRM wins, the other would
      // stay "active" and empty forever.
      if (await getAmoConnection(ws.id)) {
        set.status = 409
        return { error: "other_crm_connected" }
      }
      // The agent reference must belong to this workspace, not just exist.
      if (body.agentId && !(await getAgent(ws.id, body.agentId))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      try {
        const conn = await connectPortal(ws.id, body.agentId ?? null, body.webhookUrl)
        await db.insert(schema.auditLogs).values({
          workspaceId: ws.id,
          actorId: user.id,
          action: "crm.bitrix24.connect",
          payloadJson: JSON.stringify({ portal: conn.portalUrl }),
        })
        set.status = 201
        return {
          id: conn.id,
          portalUrl: conn.portalUrl,
          status: conn.status,
        }
      } catch (e) {
        set.status = 400
        return {
          error: e instanceof Bitrix24Error ? e.code : "connect_failed",
        }
      }
    },
    {
      auth: true,
      body: t.Object({
        webhookUrl: t.String({ minLength: 1 }),
        agentId: t.Optional(t.String()),
      }),
    },
  )

  .delete(
    "/connection/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Журнал — только о том, что случилось: раньше запрос с чужим или
      // выдуманным id отвечал 204 и писал «отключил Bitrix24», хотя удалять
      // было нечего, и журнал можно было засорить ложными событиями.
      if (!(await deleteConnection(ws.id, params.id))) {
        set.status = 404
        return { error: "not_found" }
      }
      await db.insert(schema.auditLogs).values({
        workspaceId: ws.id,
        actorId: user.id,
        action: "crm.bitrix24.disconnect",
      })
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  // Leads list for the CRM Kanban page — proxied through our API so the
  // browser never sees the raw webhook URL.
  .get(
    "/leads",
    async ({ user, query, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const webhookUrl = await getWebhookUrl(ws.id)
      if (!webhookUrl) {
        set.status = 400
        return { error: "no_bitrix24_connection" }
      }
      try {
        const leads = await listLeads(webhookUrl, clampLimit(query.limit, 50, 200))
        return { leads }
      } catch (e) {
        set.status = 502
        return {
          error: "bitrix24_unreachable",
          detail: e instanceof Error ? e.message : undefined,
        }
      }
    },
    {
      auth: true,
      query: t.Object({ limit: t.Optional(t.String()) }),
    },
  )
