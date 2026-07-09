import { and, count, countDistinct, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@linza/db";

export function pctDelta(current: number, previous: number): number {
  if (previous === 0) return 0;
  return Math.round(((current - previous) / previous) * 100);
}

export async function getChatCount(workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.conversations)
    .where(eq(schema.conversations.workspaceId, workspaceId));
  return row?.n ?? 0;
}

export async function getActiveAgentCount(workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.workspaceId, workspaceId),
        eq(schema.agents.status, "active"),
      ),
    );
  return row?.n ?? 0;
}

export async function getUniqueContacts(
  workspaceId: string,
  days = 7,
): Promise<number> {
  const [row] = await db
    .select({ n: countDistinct(schema.conversations.externalChatId) })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, workspaceId),
        gte(
          schema.conversations.startedAt,
          sql`now() - (${days} || ' days')::interval`,
        ),
      ),
    );
  return row?.n ?? 0;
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
        gte(
          schema.conversations.startedAt,
          sql`now() - (${sinceDays} || ' days')::interval`,
        ),
        lt(
          schema.conversations.startedAt,
          sql`now() - (${untilDays} || ' days')::interval`,
        ),
      ),
    );
  return row?.n ?? 0;
}

export async function getChatDelta(workspaceId: string): Promise<number> {
  const [cur, prev] = await Promise.all([
    getConversationPeriodCount(workspaceId, 14, 0),
    getConversationPeriodCount(workspaceId, 28, 14),
  ]);
  return pctDelta(cur, prev);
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
        ) as next_role
      from messages m
      join conversations c on c.id = m.conversation_id
      where c.workspace_id = ${workspaceId}
        and m.created_at > now() - (${days} || ' days')::interval
    ) t
    where t.role = 'user' and t.next_role = 'assistant'
  `);
  const first = (rows as unknown as Array<{ avg_sec: number | null }>)[0];
  const v = first?.avg_sec;
  return v == null ? null : Math.round(v * 10) / 10;
}

/** Zero-filled daily conversation counts over the last `days`, oldest→newest. */
export async function getConversationTrend(
  workspaceId: string,
  days = 14,
): Promise<{ day: string; count: number }[]> {
  const rows = await db.execute(sql`
    select to_char(d.day, 'YYYY-MM-DD') as day,
           coalesce(count(c.id), 0)::int as count
    from generate_series(
      (now() - (${days - 1} || ' days')::interval)::date,
      now()::date,
      '1 day'
    ) as d(day)
    left join conversations c
      on c.workspace_id = ${workspaceId}
     and c.started_at::date = d.day
    group by d.day
    order by d.day
  `);
  return rows as unknown as { day: string; count: number }[];
}

export type ActivityItem = {
  type: "agentCreated" | "conversationStarted" | "docUploaded";
  label: string;
  at: string;
  channel?: string;
};

export async function getRecentActivity(
  workspaceId: string,
  limit = 8,
): Promise<ActivityItem[]> {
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
        at: schema.knowledgeSources.createdAt,
      })
      .from(schema.knowledgeSources)
      .where(eq(schema.knowledgeSources.workspaceId, workspaceId))
      .orderBy(desc(schema.knowledgeSources.createdAt))
      .limit(limit),
  ]);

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
    ...sources.map((s) => ({
      type: "docUploaded" as const,
      label: s.name,
      at: s.at.toISOString(),
    })),
  ];

  return items.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}
