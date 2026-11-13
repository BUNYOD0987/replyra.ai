import { Elysia, t } from "elysia"
import { listAgents } from "../../services/agents"
import {
  type RecentConversation,
  getAvgResponseLatencySec,
  getChannelBreakdown,
  getConversationTrend,
  getKpiCounts,
  getRecentActivity,
  getRecentConversations,
  getWindowContacts,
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

type TrendWindowData = {
  trend: { day: string; count: number }[]
  contacts: number
  avgLatencySec: number | null
  channels: { channel: string; count: number }[]
}

type OverviewData = {
  kpis: {
    chats: number
    contacts: number
    activeAgents: number
    avgLatencySec: number | null
    deltas: { chats: number | null }
  }
  /** Что уже настроено — дашборд рисует по этому онбординг вместо нулей.
   *  tested — диалоги песочницы: в «Чаты» они не входят, а шаг чек-листа
   *  «спросите свою цену» закрывают именно они. */
  setup: { agents: number; knowledge: number; channels: number; tested: number }
  trend: { day: string; count: number }[]
  channels: { channel: string; count: number }[]
  activity: {
    type: string
    label: string
    at: string
    channel?: string
    failed?: boolean
  }[]
  recentConversations: RecentConversation[]
}
const cache = new Map<string, { at: number; data: OverviewData | TrendWindowData }>()

/**
 * Пока воркспейс не настроен, обзор не кэшируем: по нему рисуется чек-лист
 * запуска. С кэшем владелец создавал агента, возвращался на панель — и
 * 30 секунд видел «Создайте агента», как будто ничего не сохранилось.
 *
 * Вопрос в песочнице — тоже шаг чек-листа («Спросите свою цену», setup.tested > 0).
 * Без него в условии обзор с агентом, прайсом и каналом, но без проверки
 * кэшировался, и после вопроса в песочнице шаг полминуты оставался открытым.
 */
const isSetUp = (d: OverviewData) =>
  d.setup.agents > 0 && d.setup.knowledge > 0 && d.setup.channels > 0 && d.setup.tested > 0

const trendSchema = t.Array(t.Object({ day: t.String(), count: t.Number() }))

export const metricsModule = new Elysia({ prefix: "/metrics", tags: ["metrics"] })
  .use(authPlugin)
  .get(
    "/overview",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)

      const hit = cache.get(ws.id) as { at: number; data: OverviewData } | undefined
      if (hit && Date.now() - hit.at < CACHE_TTL_MS && isSetUp(hit.data)) {
        return hit.data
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
          tested: kpis.setupTested,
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
          tested: t.Number(),
        }),
        trend: trendSchema,
        channels: t.Array(t.Object({ channel: t.String(), count: t.Number() })),
        activity: t.Array(
          t.Object({
            type: t.String(),
            label: t.String(),
            at: t.String(),
            channel: t.Optional(t.String()),
            // Документ не разобрался (status = error). Отдельным флагом, а не
            // новым type: API выкатывается раньше веба, и старый веб прочёл бы
            // незнакомый type как «Новый диалог: broken.pdf».
            failed: t.Optional(t.Boolean()),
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
  /**
   * Что уже настроено — для полоски шагов мастера запуска на страницах
   * агента, базы знаний, песочницы и каналов. Отдельно от обзора: тому нужны
   * ещё пять запросов (тренд, активность, диалоги), а полоске — одна строка.
   * Не кэшируется по той же причине, что и обзор ненастроенного воркспейса:
   * шаг обязан отмечаться сразу, как только он сделан.
   */
  .get(
    "/setup",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const [kpis, agents] = await Promise.all([getKpiCounts(ws.id), listAgents(ws.id)])
      return {
        agents: kpis.setupAgents,
        knowledge: kpis.setupKnowledge,
        channels: kpis.setupChannels,
        tested: kpis.setupTested,
        // Самый новый агент: к нему ведут шаги «проверка» и «канал».
        agentId: agents[0]?.id ?? null,
      }
    },
    {
      auth: true,
      response: t.Object({
        agents: t.Number(),
        knowledge: t.Number(),
        channels: t.Number(),
        tested: t.Number(),
        agentId: t.Union([t.String(), t.Null()]),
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
        return hit.data as TrendWindowData
      }

      // Окно отдаётся ЦЕЛИКОМ, а не одной серией: на аналитике переключатель
      // 7/30/90 двигал только график и плитку «Чаты», а «Контакты» так и
      // оставались за 7 дней, «Скорость ответа» — за 14, разбивка по каналам —
      // за 30. Четыре разных периода под одним ярлыком: выбрав «90 дней»,
      // владелец сравнивал квартал с недельными контактами и делал из этого
      // выводы. Всё, что зависит от окна, считается по одному и тому же days.
      const [trend, contacts, avgLatencySec, channels] = await Promise.all([
        getConversationTrend(ws.id, days),
        getWindowContacts(ws.id, days),
        getAvgResponseLatencySec(ws.id, days),
        getChannelBreakdown(ws.id, days),
      ])
      const data = { trend, contacts, avgLatencySec, channels }
      cache.set(key, { at: Date.now(), data })
      return data
    },
    {
      auth: true,
      query: t.Object({ days: t.Optional(t.String()) }),
      response: t.Object({
        trend: trendSchema,
        contacts: t.Number(),
        avgLatencySec: t.Union([t.Number(), t.Null()]),
        channels: t.Array(t.Object({ channel: t.String(), count: t.Number() })),
      }),
    },
  )
