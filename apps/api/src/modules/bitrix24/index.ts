import { Elysia, t } from "elysia";
import { authPlugin } from "../auth/plugin";
import { requireUserWorkspace } from "../../services/workspace";
import {
  connectPortal,
  deleteConnection,
  getConnection,
  getWebhookUrl,
  listLeads,
  Bitrix24Error,
} from "../../services/bitrix24";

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
      const ws = await requireUserWorkspace(user.id);
      const conn = await getConnection(ws.id);
      if (!conn) return null;
      // Never expose the encrypted webhook URL — only metadata.
      return {
        id: conn.id,
        portalUrl: conn.portalUrl,
        status: conn.status,
        agentId: conn.agentId,
        createdAt: conn.createdAt,
      };
    },
    { auth: true },
  )

  .post(
    "/connection",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id);
      try {
        const conn = await connectPortal(ws.id, body.agentId ?? null, body.webhookUrl);
        set.status = 201;
        return {
          id: conn.id,
          portalUrl: conn.portalUrl,
          status: conn.status,
        };
      } catch (e) {
        set.status = 400;
        return {
          error: e instanceof Bitrix24Error ? e.code : "connect_failed",
        };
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
      const ws = await requireUserWorkspace(user.id);
      await deleteConnection(ws.id, params.id);
      set.status = 204;
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  // Leads list for the CRM Kanban page — proxied through our API so the
  // browser never sees the raw webhook URL.
  .get(
    "/leads",
    async ({ user, query, set }) => {
      const ws = await requireUserWorkspace(user.id);
      const webhookUrl = await getWebhookUrl(ws.id);
      if (!webhookUrl) {
        set.status = 400;
        return { error: "no_bitrix24_connection" };
      }
      try {
        const leads = await listLeads(webhookUrl, Number(query.limit ?? 50));
        return { leads };
      } catch (e) {
        set.status = 502;
        return {
          error: "bitrix24_unreachable",
          detail: e instanceof Error ? e.message : undefined,
        };
      }
    },
    {
      auth: true,
      query: t.Object({ limit: t.Optional(t.String()) }),
    },
  );
