import "server-only";
import { eq, and } from "drizzle-orm";
import { db, schema } from "@linza/db";
import type { Workflow } from "@linza/db/schema";

export async function getWorkflow(
  workspaceId: string,
  agentId: string
): Promise<Workflow | null> {
  const rows = await db
    .select()
    .from(schema.workflows)
    .where(
      and(
        eq(schema.workflows.agentId, agentId),
        eq(schema.workflows.workspaceId, workspaceId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function saveWorkflow(
  workspaceId: string,
  agentId: string,
  data: { nodesJson: string; edgesJson: string; name?: string }
): Promise<Workflow> {
  const existing = await getWorkflow(workspaceId, agentId);

  if (existing) {
    const [updated] = await db
      .update(schema.workflows)
      .set({
        nodesJson: data.nodesJson,
        edgesJson: data.edgesJson,
        updatedAt: new Date(),
      })
      .where(eq(schema.workflows.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(schema.workflows)
    .values({
      workspaceId,
      agentId,
      name: data.name ?? "Main flow",
      nodesJson: data.nodesJson,
      edgesJson: data.edgesJson,
    })
    .returning();
  return created;
}
