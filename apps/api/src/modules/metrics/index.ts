import { Elysia, t } from "elysia";
import { authPlugin } from "../auth/plugin";
import { requireUserWorkspace } from "../../services/workspace";
import {
  getKpiCounts,
  pctDelta,
  getAvgResponseLatencySec,
  getConversationTrend,
  getRecentActivity,
} from "../../services/metrics";

/**
 * Tiny in-memory cache: metrics are aggregate counts that change slowly, but
 * the Supabase link is ~1.3s per call. Cache per-workspace for 30s so repeated
 * dashboard loads / tab switches are instant. Keys: workspaceId. Not shared
 * across processes — fine for a single API instance (dev / small prod).
 */
const CACHE_TTL_MS = 30_000;

type OverviewData = {
  kpis: {
    chats: number;
    contacts: number;
    activeAgents: number;
    avgLatencySec: number | null;
    deltas: { chats: number };
  };
  trend: { day: string; count: number }[];
  activity: {
    type: string;
    label: string;
    at: string;
    channel?: string;
  }[];
};
const cache = new Map<string, { at: number; data: OverviewData }>();

export const metricsModule = new Elysia({ prefix: "/metrics", tags: ["metrics"] })
  .use(authPlugin)
  .get(
    "/overview",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id);

      const hit = cache.get(ws.id);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return hit.data;
      }

      // KPI counts collapsed into ONE round-trip (was 4 + 2 for delta = 6).
      const [kpis, avgLatencySec, trend, activity] = await Promise.all([
        getKpiCounts(ws.id),
        getAvgResponseLatencySec(ws.id, 14),
        getConversationTrend(ws.id, 14),
        getRecentActivity(ws.id, 8),
      ]);
      const data: OverviewData = {
        kpis: {
          chats: kpis.chats,
          contacts: kpis.contacts,
          activeAgents: kpis.activeAgents,
          avgLatencySec,
          deltas: { chats: pctDelta(kpis.chatsCur, kpis.chatsPrev) },
        },
        trend,
        activity,
      };
      cache.set(ws.id, { at: Date.now(), data });
      return data;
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
