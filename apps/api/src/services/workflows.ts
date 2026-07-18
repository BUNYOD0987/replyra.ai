import { db, schema } from "@replyra/db"
import type { Workflow } from "@replyra/db/schema"
import { and, eq } from "drizzle-orm"

export async function getWorkflow(workspaceId: string, agentId: string): Promise<Workflow | null> {
  const rows = await db
    .select()
    .from(schema.workflows)
    .where(
      and(eq(schema.workflows.workspaceId, workspaceId), eq(schema.workflows.agentId, agentId)),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function saveWorkflow(
  workspaceId: string,
  agentId: string,
  input: { nodesJson: string; edgesJson: string; name?: string; enabled?: boolean },
): Promise<Workflow> {
  const existing = await getWorkflow(workspaceId, agentId)
  if (existing) {
    const [updated] = await db
      .update(schema.workflows)
      .set({
        nodesJson: input.nodesJson,
        edgesJson: input.edgesJson,
        name: input.name,
        // Omitted → keep the stored switch (autosave must not flip it).
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        version: existing.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.workflows.id, existing.id))
      .returning()
    return updated
  }
  const [created] = await db
    .insert(schema.workflows)
    .values({
      workspaceId,
      agentId,
      name: input.name ?? "Main flow",
      nodesJson: input.nodesJson,
      edgesJson: input.edgesJson,
      enabled: input.enabled ?? false,
    })
    .returning()
  return created
}
