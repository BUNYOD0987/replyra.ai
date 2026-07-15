import { eq, and, desc } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import type { Agent } from "@replyra/db/schema";

export type AgentInput = {
  name: string;
  language?: string;
  voice?: string | null;
  tone?: string;
  systemPrompt?: string | null;
  temperature?: number;
  model?: string | null;
};

export async function listAgents(workspaceId: string): Promise<Agent[]> {
  return db
    .select()
    .from(schema.agents)
    .where(eq(schema.agents.workspaceId, workspaceId))
    .orderBy(desc(schema.agents.createdAt));
}

export async function getAgent(
  workspaceId: string,
  agentId: string,
): Promise<Agent | null> {
  const rows = await db
    .select()
    .from(schema.agents)
    .where(
      and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function createAgent(
  workspaceId: string,
  input: AgentInput,
): Promise<Agent> {
  const [agent] = await db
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
      status: "draft",
    })
    .returning();
  return agent;
}

export async function updateAgent(
  workspaceId: string,
  agentId: string,
  input: Partial<AgentInput>,
): Promise<Agent | null> {
  const [agent] = await db
    .update(schema.agents)
    .set({ ...input, updatedAt: new Date() })
    .where(
      and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)),
    )
    .returning();
  return agent ?? null;
}

export async function updateAgentStatus(
  workspaceId: string,
  agentId: string,
  status: "draft" | "active" | "paused",
): Promise<Agent | null> {
  const [agent] = await db
    .update(schema.agents)
    .set({ status, updatedAt: new Date() })
    .where(
      and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)),
    )
    .returning();
  return agent ?? null;
}

export async function deleteAgent(
  workspaceId: string,
  agentId: string,
): Promise<void> {
  await db
    .delete(schema.agents)
    .where(
      and(eq(schema.agents.id, agentId), eq(schema.agents.workspaceId, workspaceId)),
    );
}
