import { Elysia, t } from "elysia";
import { authPlugin } from "../auth/plugin";
import { requireUserWorkspace } from "../../services/workspace";
import {
  getChatCount,
  getChatDelta,
  getActiveAgentCount,
  getUniqueContacts,
  getAvgResponseLatencySec,
  getConversationTrend,
  getRecentActivity,
} from "../../services/metrics";

export const metricsModule = new Elysia({ prefix: "/metrics", tags: ["metrics"] })
  .use(authPlugin)
  .get(
    "/overview",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id);
      const [
        chats,
        chatsDelta,
        activeAgents,
        contacts,
        avgLatencySec,
        trend,
        activity,
      ] = await Promise.all([
        getChatCount(ws.id),
        getChatDelta(ws.id),
        getActiveAgentCount(ws.id),
        getUniqueContacts(ws.id, 7),
        getAvgResponseLatencySec(ws.id, 14),
        getConversationTrend(ws.id, 14),
        getRecentActivity(ws.id, 8),
      ]);
      return {
        kpis: {
          chats,
          contacts,
          activeAgents,
          avgLatencySec,
          deltas: { chats: chatsDelta },
        },
        trend,
        activity,
      };
    },
    {
      auth: true,
      response: t.Object({
        kpis: t.Object({
          chats: t.Number(),
          contacts: t.Number(),
          activeAgents: t.Number(),
          avgLatencySec: t.Union([t.Number(), t.Null()]),
          deltas: t.Object({ chats: t.Number() }),
        }),
        trend: t.Array(t.Object({ day: t.String(), count: t.Number() })),
        activity: t.Array(
          t.Object({
            type: t.String(),
            label: t.String(),
            at: t.String(),
            channel: t.Optional(t.String()),
          }),
        ),
      }),
    },
  );
