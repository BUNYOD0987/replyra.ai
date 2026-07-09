import { and, count, countDistinct, eq, gte, lt, sql } from "drizzle-orm";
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
