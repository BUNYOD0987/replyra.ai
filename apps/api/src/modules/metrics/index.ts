import { Elysia, t } from "elysia"
import {
  type RecentConversation,
  getAvgResponseLatencySec,
  getChannelBreakdown,
  getConversationTrend,
  getKpiCounts,
  getRecentActivity,
  getRecentConversations,
  pctDelta,
} from "../../services/metrics"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * Tiny in-memory cache: metrics are aggregate counts that change slowly, but
 * the Supabase link is ~1.3s per call. Cache per-workspace for 30s so repeated
 * dashboard loads / tab switches are instant. Keys: workspaceId (overview) or
 * `${workspaceId}:trend:${days}`. Not shared across processes — fine for a
 * single API instance (dev / small prod).
 */
const CACHE_TTL_MS = 30_000

const TREND_WINDOWS = [7, 30, 90] as const
type TrendWindow = (typeof TREND_WINDOWS)[number]

function parseTrendDays(raw: string | undefined): TrendWindow {
  const n = Number(raw)
  return (TREND_WINDOWS as readonly number[]).includes(n) ? (n as TrendWindow) : 30
}

type OverviewData = {
  kpis: {
    chats: number
    contacts: number
    activeAgents: number
    avgLatencySec: number | null
    deltas: { chats: number | null }
  }
  /** Что уже настроено — дашборд рисует по этому онбординг вместо нулей. */
  setup: { agents: number; knowledge: number; channels: number }
  trend: { day: string; count: number }[]
  channels: { channel: string; count: number }[]
  activity: {
    type: string
    label: string
    at: string
    channel?: string
  }[]
  recentConversations: RecentConversation[]
}
const cache = new Map<
  string,
  { at: number; data: OverviewData | { trend: { day: string; count: number }[] } }
>()

const trendSchema = t.Array(t.Object({ day: t.String(), count: t.Number() }))

export const metricsModule = new Elysia({ prefix: "/metrics", tags: ["metrics"] })
  .use(authPlugin)
  .get(
    "/overview",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)

      const hit = cache.get(ws.id)
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return hit.data as OverviewData
      }

      const [kpis, avgLatencySec, trend, channels, activity, recentConversations] =
        await Promise.all([
          getKpiCounts(ws.id),
          getAvgResponseLatencySec(ws.id, 14),
          getConversationTrend(ws.id, 30),
          getChannelBreakdown(ws.id, 30),
          getRecentActivity(ws.id, 8),
          getRecentConversations(ws.id, 8),
        ])
      const data: OverviewData = {
        kpis: {
          chats: kpis.chats,
          contacts: kpis.contacts,
          activeAgents: kpis.activeAgents,
          avgLatencySec,
          deltas: { chats: pctDelta(kpis.chatsCur, kpis.chatsPrev) },
        },
        setup: {
          agents: kpis.setupAgents,
          knowledge: kpis.setupKnowledge,
          channels: kpis.setupChannels,
        },
        trend,
        channels,
        activity,
        recentConversations,
      }
      cache.set(ws.id, { at: Date.now(), data })
      return data
    },
    {
      auth: true,
      response: t.Object({
        kpis: t.Object({
          chats: t.Number(),
          contacts: t.Number(),
          activeAgents: t.Number(),
          avgLatencySec: t.Union([t.Number(), t.Null()]),
          // null = сравнивать не с чем (в прошлом периоде было ноль).
          deltas: t.Object({ chats: t.Union([t.Number(), t.Null()]) }),
        }),
        setup: t.Object({
          agents: t.Number(),
          knowledge: t.Number(),
          channels: t.Number(),
        }),
        trend: trendSchema,
        channels: t.Array(t.Object({ channel: t.String(), count: t.Number() })),
        activity: t.Array(
          t.Object({
            type: t.String(),
            label: t.String(),
            at: t.String(),
            channel: t.Optional(t.String()),
          }),
        ),
        recentConversations: t.Array(
          t.Object({
            id: t.String(),
            contactName: t.Union([t.String(), t.Null()]),
            channel: t.String(),
            agentName: t.String(),
            status: t.String(),
            lastMessageAt: t.String(),
          }),
        ),
      }),
    },
  )
  .get(
    "/trend",
    async ({ user, query }) => {
      const ws = await requireUserWorkspace(user.id)
      const days = parseTrendDays(query.days)

      const key = `${ws.id}:trend:${days}`
      const hit = cache.get(key)
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return hit.data as { trend: { day: string; count: number }[] }
      }

      const trend = await getConversationTrend(ws.id, days)
      const data = { trend }
      cache.set(key, { at: Date.now(), data })
      return data
    },
    {
      auth: true,
      query: t.Object({ days: t.Optional(t.String()) }),
      response: t.Object({ trend: trendSchema }),
    },
  )
