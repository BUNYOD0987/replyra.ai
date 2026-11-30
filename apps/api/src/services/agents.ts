import { db, schema } from "@replyra/db"
import type { Agent } from "@replyra/db/schema"
import { and, desc, eq, sql } from "drizzle-orm"
import { agentLimitOf, checkAgentLimit } from "./plan-limits"

export type AgentInput = {
  name: string
  language?: string
  voice?: string | null
  tone?: string
  systemPrompt?: string | null
  temperature?: number
  model?: string | null
  /** Пауза перед ответом, секунды (0 — не ждать). Не передана — значение не меняется. */
  replyDelaySec?: number
  /** График работы магазина, JSON {"open":"09:00","close":"21:00","closedDays":[0]}. null — убрать. */
  hoursJson?: string | null
}

export async function listAgents(workspaceId: string): Promise<Agent[]> {
  return db
    .select()
    .from(schema.agents)
    .where(eq(schema.agents.workspaceId, workspaceId))
    .orderBy(desc(schema.agents.createdAt))
}

export async function getAgent(workspaceId: string, agentId: string): Promise<Agent | null> {
  const rows = await db
    .select()
    .from(schema.agents)
    .where(and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)))
    .limit(1)
  return rows[0] ?? null
}

export async function createAgent(
  workspaceId: string,
  input: AgentInput,
  q: Pick<typeof db, "insert"> = db,
): Promise<Agent> {
  const [agent] = await q
    .insert(schema.agents)
    .values({
      workspaceId,
      name: input.name,
      language: input.language,
      voice: input.voice,
      tone: input.tone,
      systemPrompt: input.systemPrompt,
      temperature: input.temperature,
      model: input.model,
      replyDelaySec: input.replyDelaySec,
      hoursJson: input.hoursJson ?? null,
      status: "draft",
    })
    .returning()
  return agent
}

/** Ключ advisory-блокировки создания агента: первое число — «пространство»
 *  этого модуля (4217 — заявки на тариф в sales.ts). */
const AGENT_CREATE_LOCK = 4218

export type CreateAgentResult = { ok: true; agent: Agent } | { ok: false; limit: number }

/**
 * Создать агента в пределах тарифа.
 *
 * Проверка «сколько агентов уже есть» и вставка — под блокировкой на
 * воркспейс. Без неё параллельные запросы видели одно и то же старое число:
 * пять одновременных POST /agents на Start (лимит 1) давали двух агентов.
 * Блокировка транзакционная, снимается сама на commit/rollback.
 *
 * Лимит тарифа читается ДО транзакции, а внутри всё идёт через tx: запрос
 * через общий пул, пока держится соединение с блокировкой, при десятке
 * параллельных вызовов забирал бы последние соединения и вешал API.
 */
export async function createAgentWithinLimit(
  workspaceId: string,
  input: AgentInput,
): Promise<CreateAgentResult> {
  const limit = await agentLimitOf(workspaceId)
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(${AGENT_CREATE_LOCK}::int, hashtext(${workspaceId}))`,
    )
    const check = await checkAgentLimit(workspaceId, limit, tx)
    if (!check.allowed) return { ok: false, limit: check.limit }
    return { ok: true, agent: await createAgent(workspaceId, input, tx) }
  })
}

export async function updateAgent(
  workspaceId: string,
  agentId: string,
  input: Partial<AgentInput>,
): Promise<Agent | null> {
  const [agent] = await db
    .update(schema.agents)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)))
    .returning()
  return agent ?? null
}

export async function updateAgentStatus(
  workspaceId: string,
  agentId: string,
  status: "draft" | "active" | "paused",
): Promise<Agent | null> {
  const [agent] = await db
    .update(schema.agents)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)))
    .returning()
  return agent ?? null
}

/**
 * Deleting an agent cascades: every conversation it ever had, and every
 * message in them, goes with it — irrecoverably, and the CRM linkage
 * (`crmLeadId`) with it, while the billing rows survive because they are
 * workspace-scoped. A routine click in the UI could therefore wipe a
 * business's entire customer history and silently desynchronise it from
 * billing.
 *
 * The count is returned so the caller can say exactly what is about to be
 * destroyed instead of asking "are you sure?" about an unknown quantity.
 */
export async function countAgentConversations(
  workspaceId: string,
  agentId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.agentId, agentId),
        eq(schema.conversations.workspaceId, workspaceId),
      ),
    )
  return row?.n ?? 0
}

/**
 * Каналы, привязанные к агенту. Нужно ДО удаления: внешние ключи объявлены
 * ON DELETE SET NULL, поэтому каналы переживают агента, но перестают работать
 * — вебхук получает сообщение и отбрасывать его, отвечать некому.
 */
export async function agentChannelCount(workspaceId: string, agentId: string): Promise<number> {
  const [bots, accounts, widgets] = await Promise.all([
    db
      .select({ id: schema.telegramBots.id })
      .from(schema.telegramBots)
      .where(
        and(
          eq(schema.telegramBots.workspaceId, workspaceId),
          eq(schema.telegramBots.agentId, agentId),
        ),
      ),
    db
      .select({ id: schema.telegramAccounts.id })
      .from(schema.telegramAccounts)
      .where(
        and(
          eq(schema.telegramAccounts.workspaceId, workspaceId),
          eq(schema.telegramAccounts.agentId, agentId),
        ),
      ),
    db
      .select({ id: schema.widgets.id })
      .from(schema.widgets)
      .where(and(eq(schema.widgets.workspaceId, workspaceId), eq(schema.widgets.agentId, agentId))),
  ])
  return bots.length + accounts.length + widgets.length
}

export async function deleteAgent(workspaceId: string, agentId: string): Promise<void> {
  const n = await countAgentConversations(workspaceId, agentId)
  if (n > 0) {
    console.warn(
      `[api] agent deleted with history. workspace=${workspaceId} agent=${agentId} conversations=${n}`,
    )
  }
  await db
    .delete(schema.agents)
    .where(and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)))
}

/**
 * Подключили канал — агент больше не черновик.
 *
 * Агент создаётся со статусом "draft" и никем не переводился в "active":
 * карточка показывала «Черновик», пока агент уже отвечал живым клиентам.
 * Статус «приостановлен» сознательно не трогаем — владелец выключил его сам,
 * и подключение канала не должно молча включать агента обратно.
 */
export async function activateAgentOnChannelConnect(
  workspaceId: string,
  agentId: string | null,
): Promise<void> {
  if (!agentId) return
  await db
    .update(schema.agents)
    .set({ status: "active", updatedAt: new Date() })
    .where(
      and(
        eq(schema.agents.id, agentId),
        eq(schema.agents.workspaceId, workspaceId),
        eq(schema.agents.status, "draft"),
      ),
    )
}
