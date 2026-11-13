import { db, schema } from "@replyra/db"
import { and, count, countDistinct, desc, eq, gte, lt, sql } from "drizzle-orm"

/**
 * Изменение в процентах. null, когда сравнивать не с чем.
 *
 * Раньше при previous = 0 возвращался 0, и первая неделя работы бота — рост с
 * нуля до сотни диалогов — подписывалась «+0% · Без изменений за период».
 * Ровно тот момент, когда владельцу важнее всего увидеть результат.
 */
export function pctDelta(current: number, previous: number): number | null {
  if (previous === 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

/**
 * All four KPI counts in a SINGLE round-trip. Each is a conditional aggregate
 * over conversations, so one scan with `filter` is cheaper than four queries
 * across the remote Supabase link (~200ms RTT each).
 */
export async function getKpiCounts(
  workspaceId: string,
  contactsDays = 7,
  deltaCurSinceDays = 14,
  deltaPrevSinceDays = 28,
): Promise<{
  chats: number
  contacts: number
  activeAgents: number
  chatsCur: number
  chatsPrev: number
  /** Готовность рабочего пространства — для онбординга на пустом дашборде. */
  setupAgents: number
  setupKnowledge: number
  setupChannels: number
  /** Диалоги песочницы — проверки самого владельца (шаг «спросите свою цену»). */
  setupTested: number
}> {
  // channel <> 'web' — песочница (POST /chat пишет её диалоги в тот же
  // conversations). Это проверки владельца, а не клиенты: с ними «Чаты» на
  // панели и в аналитике показывали двух человек там, где писал один. Сама
  // песочница видна в «Диалогах» и считается отдельно — в setup_tested.
  const rows = await db.execute(sql`
    select
      (select count(*) from conversations
         where workspace_id = ${workspaceId} and channel <> 'web')::int as chats,
      (select count(*) from agents where workspace_id = ${workspaceId} and status = 'active')::int as active_agents,
      -- Три счётчика ниже отвечают на вопрос «настроен ли воркспейс вообще».
      -- Новый пользователь видел четыре нуля и пустой график — ни одного
      -- указания, что делать дальше. Считаем здесь же, чтобы дашборд не делал
      -- ради этого три дополнительных запроса.
      (select count(*) from agents where workspace_id = ${workspaceId})::int as setup_agents,
      -- «О компании» из интервью настройки (kind: about) — не прайс: с одним
      -- таким источником шаг «Загрузите прайс» отмечался сделанным, и первый
      -- же вопрос о цене получал «уточню у коллеги». Сравнение по тексту, а не
      -- приведение к jsonb: одна битая строка не должна ронять панель.
      (select count(*) from knowledge_sources
         where workspace_id = ${workspaceId} and status = 'ready'
           and (meta_json is null or meta_json not like '%"kind":"about"%'))::int as setup_knowledge,
      -- Все таблицы подключений, а не две из пяти: с личным номером,
      -- Instagram или WhatsApp онбординг продолжал требовать «подключите
      -- канал», хотя канал уже работал.
      ((select count(*) from telegram_bots where workspace_id = ${workspaceId})
       + (select count(*) from telegram_accounts where workspace_id = ${workspaceId})
       + (select count(*) from instagram_accounts where workspace_id = ${workspaceId})
       + (select count(*) from whatsapp_accounts where workspace_id = ${workspaceId})
       + (select count(*) from widgets where workspace_id = ${workspaceId}))::int as setup_channels,
      (select count(*) from conversations
         where workspace_id = ${workspaceId} and channel = 'web')::int as setup_tested,
      (select count(distinct external_chat_id) from conversations
         where workspace_id = ${workspaceId}
           and started_at >= now() - (${contactsDays} || ' days')::interval)::int as contacts,
      (select count(*) from conversations
         where workspace_id = ${workspaceId} and channel <> 'web'
           and started_at >= now() - (${deltaCurSinceDays} || ' days')::interval)::int as chats_cur,
      (select count(*) from conversations
         where workspace_id = ${workspaceId} and channel <> 'web'
           and started_at >= now() - (${deltaPrevSinceDays} || ' days')::interval
           and started_at <  now() - (${deltaCurSinceDays} || ' days')::interval)::int as chats_prev
  `)
  const r = (
    rows as unknown as Array<{
      chats: number
      active_agents: number
      contacts: number
      chats_cur: number
      chats_prev: number
      setup_agents: number
      setup_knowledge: number
      setup_channels: number
      setup_tested: number
    }>
  )[0]
  return {
    chats: r?.chats ?? 0,
    contacts: r?.contacts ?? 0,
    activeAgents: r?.active_agents ?? 0,
    chatsCur: r?.chats_cur ?? 0,
    chatsPrev: r?.chats_prev ?? 0,
    setupAgents: r?.setup_agents ?? 0,
    setupKnowledge: r?.setup_knowledge ?? 0,
    setupChannels: r?.setup_channels ?? 0,
    setupTested: r?.setup_tested ?? 0,
  }
}

/** Count conversations started in the window [sinceDays..untilDays) ago. */
async function getConversationPeriodCount(
  workspaceId: string,
  sinceDays: number,
  untilDays = 0,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        gte(schema.conversations.startedAt, sql`now() - (${sinceDays} || ' days')::interval`),
        lt(schema.conversations.startedAt, sql`now() - (${untilDays} || ' days')::interval`),
      ),
    )
  return row?.n ?? 0
}

export async function getChatDelta(workspaceId: string): Promise<number | null> {
  const [cur, prev] = await Promise.all([
    getConversationPeriodCount(workspaceId, 14, 0),
    getConversationPeriodCount(workspaceId, 28, 14),
  ])
  return pctDelta(cur, prev)
}

/**
 * Average seconds from a user message to the next assistant message in the
 * same conversation, over the last `days`. Returns null when no such pairs.
 */
export async function getAvgResponseLatencySec(
  workspaceId: string,
  days = 14,
): Promise<number | null> {
  const rows = await db.execute(sql`
    select avg(extract(epoch from (t.assistant_at - t.user_at)))::float8 as avg_sec
    from (
      select
        m.created_at as user_at,
        lead(m.created_at) over (
          partition by m.conversation_id order by m.created_at
        ) as assistant_at,
        m.role,
        lead(m.role) over (
          partition by m.conversation_id order by m.created_at
        ) as next_role,
        lead(m.parts_json) over (
          partition by m.conversation_id order by m.created_at
        ) as next_parts
      from messages m
      join conversations c on c.id = m.conversation_id
      where c.workspace_id = ${workspaceId}
        -- Без песочницы: скорость ответа — про клиентов, как и «Чаты».
        and c.channel <> 'web'
        and m.created_at > now() - (${days} || ' days')::interval
    ) t
    -- Только автоответы агента. Ответы живого оператора попадали в ту же
    -- метрику и растягивали её на часы: владелец видел «среднее время ответа
    -- 3 часа» и делал вывод, что бот медленный, хотя бот отвечал за секунды —
    -- это человек отвечал через полдня. Операторские реплики помечены
    -- флагом operator в parts_json.
    where t.role = 'user'
      and t.next_role = 'assistant'
      and t.next_parts not like '%"operator":true%'
  `)
  const first = (rows as unknown as Array<{ avg_sec: number | null }>)[0]
  const v = first?.avg_sec
  return v == null ? null : Math.round(v * 10) / 10
}

/**
 * Уникальные собеседники за окно. Отдельно от getKpiCounts, потому что на
 * аналитике окно выбирает пользователь, а тянуть ради одного числа весь
 * пакет KPI незачем.
 */
export async function getWindowContacts(workspaceId: string, days: number): Promise<number> {
  const rows = await db.execute(sql`
    select count(distinct external_chat_id)::int as n
    from conversations
    where workspace_id = ${workspaceId}
      and started_at >= now() - (${days} || ' days')::interval
  `)
  return (rows as unknown as Array<{ n: number }>)[0]?.n ?? 0
}

/** Zero-filled daily conversation counts over the last `days`, oldest→newest. */
export async function getConversationTrend(
  workspaceId: string,
  days = 14,
): Promise<{ day: string; count: number }[]> {
  const rows = await db.execute(sql`
    -- Дни режем по времени Ташкента, а не по UTC: разница пять часов, поэтому
    -- вечерние и ночные диалоги (а это как раз то, чем продукт торгует —
    -- «бизнес спит, агент работает») уходили во вчерашний столбик, и график
    -- показывал провал там, где был пик.
    select to_char(d.day, 'YYYY-MM-DD') as day,
           coalesce(count(c.id), 0)::int as count
    from generate_series(
      ((now() at time zone 'Asia/Tashkent') - (${days - 1} || ' days')::interval)::date,
      (now() at time zone 'Asia/Tashkent')::date,
      '1 day'
    ) as d(day)
    left join conversations c
      on c.workspace_id = ${workspaceId}
     and c.channel <> 'web' -- песочница — проверки владельца, не клиенты
     and (c.started_at at time zone 'Asia/Tashkent')::date = d.day
    group by d.day
    order by d.day
  `)
  return rows as unknown as { day: string; count: number }[]
}

export type ActivityItem = {
  type: "agentCreated" | "conversationStarted" | "docUploaded"
  label: string
  at: string
  channel?: string
  /** Только у docUploaded: источник не разобрался, агент его не видит. */
  failed?: boolean
}

export async function getRecentActivity(workspaceId: string, limit = 8): Promise<ActivityItem[]> {
  const [agents, convos, sources] = await Promise.all([
    db
      .select({ name: schema.agents.name, at: schema.agents.createdAt })
      .from(schema.agents)
      .where(eq(schema.agents.workspaceId, workspaceId))
      .orderBy(desc(schema.agents.createdAt))
      .limit(limit),
    db
      .select({
        name: schema.conversations.contactName,
        channel: schema.conversations.channel,
        at: schema.conversations.startedAt,
      })
      .from(schema.conversations)
      .where(eq(schema.conversations.workspaceId, workspaceId))
      .orderBy(desc(schema.conversations.startedAt))
      .limit(limit),
    db
      .select({
        name: schema.knowledgeSources.name,
        status: schema.knowledgeSources.status,
        at: schema.knowledgeSources.createdAt,
      })
      .from(schema.knowledgeSources)
      .where(eq(schema.knowledgeSources.workspaceId, workspaceId))
      .orderBy(desc(schema.knowledgeSources.createdAt))
      .limit(limit),
  ])

  const items: ActivityItem[] = [
    ...agents.map((a) => ({
      type: "agentCreated" as const,
      label: a.name,
      at: a.at.toISOString(),
    })),
    ...convos.map((c) => ({
      type: "conversationStarted" as const,
      label: c.name ?? "",
      channel: c.channel,
      at: c.at.toISOString(),
    })),
    // Упавший источник — не «Загружен документ»: владелец читал это как
    // «прайс на месте», хотя агент его не видит.
    ...sources.map((s) => ({
      type: "docUploaded" as const,
      label: s.name,
      at: s.at.toISOString(),
      ...(s.status === "error" && { failed: true }),
    })),
  ]

  return items.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit)
}

/** Conversation counts per channel over the last `days`, highest first.
 *  Песочница ('web') не канал к клиентам — в разбивку не входит. */
export async function getChannelBreakdown(
  workspaceId: string,
  days = 30,
): Promise<{ channel: string; count: number }[]> {
  const rows = await db.execute(sql`
    select channel, count(*)::int as count
    from conversations
    where workspace_id = ${workspaceId}
      and channel <> 'web'
      and started_at >= now() - (${days} || ' days')::interval
    group by channel
    order by count desc
  `)
  return rows as unknown as { channel: string; count: number }[]
}

export type RecentConversation = {
  id: string
  contactName: string | null
  channel: string
  agentName: string
  status: string
  lastMessageAt: string
}

/** Latest conversations with their agent name, newest activity first. */
export async function getRecentConversations(
  workspaceId: string,
  limit = 8,
): Promise<RecentConversation[]> {
  const rows = await db
    .select({
      id: schema.conversations.id,
      contactName: schema.conversations.contactName,
      channel: schema.conversations.channel,
      agentName: schema.agents.name,
      status: schema.conversations.status,
      lastMessageAt: schema.conversations.lastMessageAt,
    })
    .from(schema.conversations)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.conversations.agentId))
    .where(eq(schema.conversations.workspaceId, workspaceId))
    .orderBy(desc(schema.conversations.lastMessageAt))
    .limit(limit)
  return rows.map((r) => ({
    ...r,
    lastMessageAt: r.lastMessageAt.toISOString(),
  }))
}
